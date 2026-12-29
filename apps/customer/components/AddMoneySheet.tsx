import {
  RAZORPAY_MAX_TOPUP_PAISE,
  RAZORPAY_MIN_TOPUP_PAISE,
} from "@athang/shared";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import {
  AlertCircle,
  ShieldCheck,
  Smartphone,
  X,
} from "lucide-react-native";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  API_BASE_URL,
  ApiError,
  createRazorpayOrder,
  fetchMyTransactions,
  verifyRazorpayPayment,
} from "../lib/api";

interface RazorpayWebHandlerResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayWebOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  config: {
    display: {
      blocks: Record<
        string,
        {
          name: string;
          instruments: Array<{
            method: string;
            flows?: Array<"intent" | "qr" | "collect">;
          }>;
        }
      >;
      sequence: string[];
      preferences: {
        show_default_blocks: boolean;
      };
    };
  };
  theme: { color: string };
  handler: (response: RazorpayWebHandlerResponse) => void;
  modal?: { ondismiss?: () => void };
}

interface RazorpayWebInstance {
  open: () => void;
  on: (
    event: string,
    cb: (err: { error?: { description?: string } }) => void
  ) => void;
}

type WebWindow = Window & {
  Razorpay?: new (options: RazorpayWebOptions) => RazorpayWebInstance;
};

interface AddMoneySheetProps {
  visible: boolean;
  walletBalance: string;
  latestTransactionId: string | null;
  onClose: () => void;
  onTopUpSettled: (result: {
    walletBalance: string;
    message: string;
  }) => void;
}

const POLL_ATTEMPTS = 4;
const POLL_INTERVAL_MS = 2000;
const RAZORPAY_CHECKOUT_SRC = "https://checkout.razorpay.com/v1/checkout.js";

function parseBalanceToPaise(amountStr: string): number {
  const trimmed = amountStr.trim();
  const neg = trimmed.startsWith("-");
  const clean = neg ? trimmed.slice(1) : trimmed;
  const [r = "0", p = ""] = clean.split(".");
  const paise = Number(r) * 100 + Number(p.padEnd(2, "0").slice(0, 2));
  return neg ? -paise : paise;
}

function parseRupeesInputToPaise(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return null;
  const [wholeStr = "0", fracStr = ""] = trimmed.split(".");
  const whole = Number(wholeStr);
  const frac = Number(fracStr.padEnd(2, "0"));
  if (!Number.isSafeInteger(whole) || !Number.isSafeInteger(frac)) return null;
  return whole * 100 + frac;
}

function formatPaiseToDisplay(paise: number): string {
  const abs = Math.abs(paise);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  if (frac === 0) {
    return whole.toLocaleString("en-IN");
  }
  return `${whole.toLocaleString("en-IN")}.${String(frac).padStart(2, "0")}`;
}

function formatPaiseToInput(paise: number): string {
  const whole = Math.floor(paise / 100);
  const frac = paise % 100;
  return frac === 0 ? String(whole) : `${whole}.${String(frac).padStart(2, "0")}`;
}

function loadRazorpayWebSdk(): Promise<
  new (options: RazorpayWebOptions) => RazorpayWebInstance
> {
  return new Promise((resolve, reject) => {
    const win = window as WebWindow;
    if (win.Razorpay) {
      resolve(win.Razorpay);
      return;
    }

    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${RAZORPAY_CHECKOUT_SRC}"]`
    );

    const onReady = () => {
      if (win.Razorpay) {
        resolve(win.Razorpay);
      } else {
        reject(new Error("Razorpay Checkout failed to initialize."));
      }
    };

    const onErr = () => {
      reject(
        new Error(
          "Unable to load Razorpay Checkout. Check your internet connection and retry."
        )
      );
    };

    if (existing) {
      existing.addEventListener("load", onReady, { once: true });
      existing.addEventListener("error", onErr, { once: true });
      return;
    }

    const script = document.createElement("script");
    script.src = RAZORPAY_CHECKOUT_SRC;
    script.async = true;
    script.addEventListener("load", onReady, { once: true });
    script.addEventListener("error", onErr, { once: true });
    document.body.appendChild(script);
  });
}

function extractCallbackParams(url: string): {
  status?: string;
  razorpay_order_id?: string;
  razorpay_payment_id?: string;
  razorpay_signature?: string;
} {
  try {
    const parsed = new URL(url);
    return {
      status: parsed.searchParams.get("status") ?? undefined,
      razorpay_order_id:
        parsed.searchParams.get("razorpay_order_id") ?? undefined,
      razorpay_payment_id:
        parsed.searchParams.get("razorpay_payment_id") ?? undefined,
      razorpay_signature:
        parsed.searchParams.get("razorpay_signature") ?? undefined,
    };
  } catch {
    const parsed = Linking.parse(url);
    const qp = (parsed.queryParams ?? {}) as Record<string, unknown>;
    return {
      status: typeof qp.status === "string" ? qp.status : undefined,
      razorpay_order_id:
        typeof qp.razorpay_order_id === "string"
          ? qp.razorpay_order_id
          : undefined,
      razorpay_payment_id:
        typeof qp.razorpay_payment_id === "string"
          ? qp.razorpay_payment_id
          : undefined,
      razorpay_signature:
        typeof qp.razorpay_signature === "string"
          ? qp.razorpay_signature
          : undefined,
    };
  }
}

export function AddMoneySheet({
  visible,
  walletBalance,
  latestTransactionId,
  onClose,
  onTopUpSettled,
}: AddMoneySheetProps) {
  const [amountInput, setAmountInput] = useState("500");
  const [submitting, setSubmitting] = useState(false);
  const [statusLabel, setStatusLabel] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const activeSessionRef = useRef(true);

  const balancePaise = useMemo(
    () => parseBalanceToPaise(walletBalance),
    [walletBalance]
  );

  const dueChipPaise = useMemo(() => {
    if (balancePaise >= 0) return null;
    const due = -balancePaise;
    if (due < RAZORPAY_MIN_TOPUP_PAISE || due > RAZORPAY_MAX_TOPUP_PAISE) {
      return null;
    }
    return due;
  }, [balancePaise]);

  const presetChips = useMemo(() => {
    const chips: Array<{ label: string; paise: number; highlight?: boolean }> =
      [];
    if (dueChipPaise !== null) {
      chips.push({
        label: `Pay Due (₹${formatPaiseToDisplay(dueChipPaise)})`,
        paise: dueChipPaise,
        highlight: true,
      });
    }
    chips.push(
      { label: "₹500", paise: 50_000 },
      { label: "₹1,000", paise: 100_000 },
      { label: "₹2,000", paise: 200_000 }
    );
    return chips;
  }, [dueChipPaise]);

  useEffect(() => {
    activeSessionRef.current = visible;
    if (visible) {
      setErrorMsg(null);
      setStatusLabel(null);
      setSubmitting(false);
      setAmountInput(
        dueChipPaise !== null ? formatPaiseToInput(dueChipPaise) : "500"
      );
    }
  }, [visible, dueChipPaise]);

  useEffect(() => {
    return () => {
      activeSessionRef.current = false;
    };
  }, []);

  async function pollForSettlement(
    preBalance: string,
    preLatestTxId: string | null,
    amountPaise: number
  ): Promise<boolean> {
    if (!activeSessionRef.current) return false;
    setStatusLabel("Checking payment status...");

    for (let attempt = 0; attempt < POLL_ATTEMPTS; attempt++) {
      if (!activeSessionRef.current) return false;
      if (attempt > 0) {
        await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
      }
      if (!activeSessionRef.current) return false;

      try {
        const res = await fetchMyTransactions(10);
        const latestTx = res.transactions[0];
        const hasNewCredit =
          latestTx &&
          latestTx.id !== preLatestTxId &&
          latestTx.type === "credit_razorpay";
        const balanceChanged = res.walletBalance !== preBalance;

        if (hasNewCredit || balanceChanged) {
          onTopUpSettled({
            walletBalance: res.walletBalance,
            message: `₹${formatPaiseToDisplay(amountPaise)} added to your Athang wallet.`,
          });
          onClose();
          return true;
        }
      } catch {
        // Ignore transient polling failures and continue remaining retries
      }
    }

    return false;
  }

  async function handleVerifyWithFallback(
    payload: RazorpayWebHandlerResponse,
    preBalance: string,
    preLatestTxId: string | null,
    amountPaise: number
  ) {
    setStatusLabel("Confirming payment...");
    try {
      const verified = await verifyRazorpayPayment(payload);
      if (!activeSessionRef.current) return;
      onTopUpSettled({
        walletBalance: verified.walletBalance,
        message: `₹${formatPaiseToDisplay(amountPaise)} added to your Athang wallet.`,
      });
      onClose();
    } catch (err) {
      const isTransient =
        err instanceof ApiError && (err.status === 0 || err.status >= 500);
      if (isTransient) {
        const settled = await pollForSettlement(
          preBalance,
          preLatestTxId,
          amountPaise
        );
        if (settled || !activeSessionRef.current) return;
      }
      if (activeSessionRef.current) {
        setErrorMsg(
          err instanceof ApiError
            ? err.message
            : "Could not verify payment right now. Pull to refresh your passbook shortly."
        );
      }
    }
  }

  async function handleAddMoney() {
    if (submitting) return;
    setErrorMsg(null);

    const amountPaise = parseRupeesInputToPaise(amountInput);
    if (amountPaise === null) {
      setErrorMsg("Enter a valid rupee amount (up to 2 decimal places).");
      return;
    }
    if (amountPaise < RAZORPAY_MIN_TOPUP_PAISE) {
      setErrorMsg("Minimum wallet top-up is ₹100.");
      return;
    }
    if (amountPaise > RAZORPAY_MAX_TOPUP_PAISE) {
      setErrorMsg("Maximum wallet top-up is ₹50,000.");
      return;
    }

    const preBalance = walletBalance;
    const preLatestTxId = latestTransactionId;

    setSubmitting(true);
    setStatusLabel("Creating payment order...");
    let launchedWebModal = false;

    try {
      const returnUrl =
        Platform.OS !== "web" ? Linking.createURL("passbook") : undefined;
      const order = await createRazorpayOrder(amountPaise, returnUrl);
      if (!activeSessionRef.current) return;

      if (Platform.OS === "web") {
        setStatusLabel("Opening UPI checkout...");
        const RazorpayCtor = await loadRazorpayWebSdk();
        if (!activeSessionRef.current) return;

        const rzp = new RazorpayCtor({
          key: order.keyId,
          amount: order.amountPaise,
          currency: order.currency,
          name: "Athang Dairy Farm",
          description: "A2 Milk Wallet Top-Up",
          order_id: order.orderId,
          config: {
            display: {
              blocks: {
                upi_first: {
                  name: "Pay with UPI App or QR",
                  instruments: [
                    {
                      method: "upi",
                      flows: ["intent", "qr"],
                    },
                  ],
                },
              },
              sequence: ["block.upi_first"],
              preferences: {
                show_default_blocks: !order.upiOnly,
              },
            },
          },
          theme: { color: "#1B4332" },
          handler: (response) => {
            void handleVerifyWithFallback(
              response,
              preBalance,
              preLatestTxId,
              order.amountPaise
            ).finally(() => {
              if (activeSessionRef.current) {
                setSubmitting(false);
                setStatusLabel(null);
              }
            });
          },
          modal: {
            ondismiss: () => {
              if (activeSessionRef.current) {
                setSubmitting(false);
                setStatusLabel(null);
              }
            },
          },
        });

        rzp.on("payment.failed", (failure) => {
          if (activeSessionRef.current) {
            setSubmitting(false);
            setStatusLabel(null);
            setErrorMsg(
              failure?.error?.description ||
                "Payment was not completed. Please try again."
            );
          }
        });

        rzp.open();
        launchedWebModal = true;
        return;
      }

      // Native (Expo Go / standalone Android APK)
      setStatusLabel("Opening UPI checkout...");
      const checkoutUrl = `${API_BASE_URL}${order.checkoutPath}`;
      const result = await WebBrowser.openAuthSessionAsync(
        checkoutUrl,
        returnUrl!
      );
      if (!activeSessionRef.current) return;

      if (result.type === "success" && result.url) {
        const cb = extractCallbackParams(result.url);
        if (
          cb.razorpay_order_id &&
          cb.razorpay_payment_id &&
          cb.razorpay_signature
        ) {
          await handleVerifyWithFallback(
            {
              razorpay_order_id: cb.razorpay_order_id,
              razorpay_payment_id: cb.razorpay_payment_id,
              razorpay_signature: cb.razorpay_signature,
            },
            preBalance,
            preLatestTxId,
            order.amountPaise
          );
          return;
        }

        if (cb.status === "cancelled") {
          return;
        }

        if (cb.status === "failed" || cb.status === "expired") {
          setErrorMsg(
            cb.status === "expired"
              ? "Checkout session expired. Please try again."
              : "Payment was not completed. Please try again."
          );
          return;
        }
      }

      // Dismissed/returned without params (e.g. paid in UPI app while browser closed)
      await pollForSettlement(preBalance, preLatestTxId, order.amountPaise);
    } catch (err) {
      if (activeSessionRef.current) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "Could not start wallet top-up. Please try again."
        );
      }
    } finally {
      if (!launchedWebModal && activeSessionRef.current) {
        setSubmitting(false);
        setStatusLabel(null);
      }
    }
  }

  const parsedPaise = parseRupeesInputToPaise(amountInput);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={() => {
        if (!submitting) onClose();
      }}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        className="flex-1 justify-end bg-black/40"
      >
        <View className="w-full max-w-md self-center rounded-t-2xl border-t border-border bg-background px-5 pb-7 pt-5">
          <View className="mb-4 flex-row items-center justify-between">
            <View>
              <Text className="font-serif text-[22px] leading-[28px] text-foreground">
                Add Money to Wallet
              </Text>
              <Text className="mt-0.5 font-sans text-xs text-muted-foreground">
                Instant UPI Intent &amp; QR • ₹100 to ₹50,000
              </Text>
            </View>
            <Pressable
              onPress={() => {
                if (!submitting) onClose();
              }}
              disabled={submitting}
              className="h-[44px] w-[44px] items-center justify-center rounded-full border border-border bg-card"
              accessibilityLabel="Close add money sheet"
            >
              <X size={18} color="#1B4332" strokeWidth={1.75} />
            </Pressable>
          </View>

          {errorMsg ? (
            <View className="mb-4 flex-row items-start rounded-md border border-missed/20 bg-missed-surface px-3.5 py-3">
              <AlertCircle size={18} color="#9B2226" strokeWidth={1.75} />
              <Text className="ml-2.5 flex-1 font-sans-medium text-xs text-missed">
                {errorMsg}
              </Text>
            </View>
          ) : null}

          {statusLabel ? (
            <View className="mb-4 flex-row items-center rounded-md border border-border bg-card px-3.5 py-3">
              <ActivityIndicator size="small" color="#1B4332" />
              <Text className="ml-2.5 font-sans-medium text-xs text-foreground">
                {statusLabel}
              </Text>
            </View>
          ) : null}

          {/* Preset Chips */}
          <View className="mb-4 flex-row flex-wrap gap-2">
            {presetChips.map((chip) => {
              const selected = parsedPaise === chip.paise;
              return (
                <Pressable
                  key={chip.label}
                  onPress={() => {
                    setErrorMsg(null);
                    setAmountInput(formatPaiseToInput(chip.paise));
                  }}
                  disabled={submitting}
                  className={`min-h-[44px] justify-center rounded-full border px-3.5 py-2 ${
                    selected
                      ? "border-primary bg-primary"
                      : chip.highlight
                        ? "border-accent bg-paused-surface"
                        : "border-border bg-card"
                  }`}
                >
                  <Text
                    className={`font-sans-semibold text-xs ${
                      selected
                        ? "text-primary-foreground"
                        : chip.highlight
                          ? "text-accent"
                          : "text-foreground"
                    }`}
                    style={{ fontVariant: ["tabular-nums"] }}
                  >
                    {chip.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Custom Amount Input */}
          <Text className="mb-1.5 font-sans-semibold text-xs uppercase tracking-wider text-muted-foreground">
            Top-Up Amount (₹)
          </Text>
          <View className="mb-4 flex-row items-center rounded-xl border border-border bg-card px-4">
            <Text className="mr-2 font-sans-bold text-xl text-foreground">
              ₹
            </Text>
            <TextInput
              value={amountInput}
              onChangeText={(text) => {
                setErrorMsg(null);
                setAmountInput(text);
              }}
              editable={!submitting}
              keyboardType="decimal-pad"
              placeholder="500"
              placeholderTextColor="#94A3B8"
              className="min-h-[48px] flex-1 font-sans-bold text-xl text-foreground"
              style={{ fontVariant: ["tabular-nums"] }}
              accessibilityLabel="Top-up amount in rupees"
            />
          </View>

          {/* Submit CTA */}
          <Pressable
            onPress={() => void handleAddMoney()}
            disabled={submitting}
            className={`min-h-[48px] flex-row items-center justify-center rounded-xl bg-primary px-4 py-3 ${
              submitting ? "opacity-75" : ""
            }`}
          >
            {submitting ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Smartphone size={18} color="#FFFFFF" strokeWidth={1.75} />
            )}
            <Text className="ml-2 font-sans-semibold text-sm text-primary-foreground">
              {submitting
                ? statusLabel || "Processing..."
                : parsedPaise && parsedPaise >= RAZORPAY_MIN_TOPUP_PAISE
                  ? `Pay ₹${formatPaiseToDisplay(parsedPaise)} via UPI`
                  : "Continue to UPI Payment"}
            </Text>
          </Pressable>

          <View className="mt-4 flex-row items-center justify-center gap-1.5">
            <ShieldCheck size={14} color="#2D6A4F" strokeWidth={1.75} />
            <Text className="font-sans text-xs text-muted-foreground">
              Secured by Razorpay • Instant Passbook Credit
            </Text>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
