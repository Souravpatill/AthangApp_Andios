"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Loader2,
  ShieldCheck,
  Smartphone,
} from "lucide-react";

interface RazorpayHandlerResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayCheckoutOptions {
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
  theme: {
    color: string;
  };
  handler: (response: RazorpayHandlerResponse) => void;
  modal?: {
    ondismiss?: () => void;
  };
}

interface RazorpayInstance {
  open: () => void;
  on: (
    event: string,
    callback: (err: { error?: { description?: string } }) => void
  ) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayCheckoutOptions) => RazorpayInstance;
  }
}

interface RazorpayCheckoutClientProps {
  orderId: string;
  amountPaise: number;
  currency: string;
  keyId: string;
  upiOnly: boolean;
  returnUrl: string;
}

type CheckoutStatus =
  | "loading_sdk"
  | "ready"
  | "opening"
  | "succeeded"
  | "cancelled"
  | "error";

function formatRupeesDisplay(amountPaise: number): string {
  return (amountPaise / 100).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function buildCallbackUrl(
  baseReturnUrl: string,
  params: Record<string, string>
): string {
  const url = new URL(baseReturnUrl);
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }
  return url.toString();
}

export function RazorpayCheckoutClient({
  orderId,
  amountPaise,
  currency,
  keyId,
  upiOnly,
  returnUrl,
}: RazorpayCheckoutClientProps) {
  const [status, setStatus] = useState<CheckoutStatus>("loading_sdk");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [redirectUrl, setRedirectUrl] = useState<string>(() =>
    buildCallbackUrl(returnUrl, {
      status: "cancelled",
      razorpay_order_id: orderId,
    })
  );
  const hasAutoOpened = useRef(false);

  const openCheckout = useCallback(() => {
    if (!window.Razorpay) {
      setStatus("error");
      setErrorMessage("Payment gateway did not finish loading. Please retry.");
      return;
    }

    setErrorMessage(null);
    setStatus("opening");

    try {
      const rzp = new window.Razorpay({
        key: keyId,
        amount: amountPaise,
        currency,
        name: "Athang Dairy Farm",
        description: "A2 Milk Wallet Top-Up",
        order_id: orderId,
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
              show_default_blocks: !upiOnly,
            },
          },
        },
        theme: {
          color: "#1B4332",
        },
        handler: (response) => {
          const target = buildCallbackUrl(returnUrl, {
            status: "success",
            razorpay_order_id: response.razorpay_order_id,
            razorpay_payment_id: response.razorpay_payment_id,
            razorpay_signature: response.razorpay_signature,
          });
          setRedirectUrl(target);
          setStatus("succeeded");
          window.location.href = target;
        },
        modal: {
          ondismiss: () => {
            setStatus((current) =>
              current === "succeeded" ? current : "cancelled"
            );
          },
        },
      });

      rzp.on("payment.failed", (failure) => {
        setStatus("error");
        setErrorMessage(
          failure?.error?.description ||
            "Payment was not completed. Please try again."
        );
      });

      rzp.open();
    } catch {
      setStatus("error");
      setErrorMessage("Could not launch UPI checkout. Please retry.");
    }
  }, [amountPaise, currency, keyId, orderId, returnUrl, upiOnly]);

  useEffect(() => {
    if (window.Razorpay) {
      setStatus("ready");
      if (!hasAutoOpened.current) {
        hasAutoOpened.current = true;
        openCheckout();
      }
      return;
    }

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );

    const handleLoad = () => {
      setStatus("ready");
      if (!hasAutoOpened.current) {
        hasAutoOpened.current = true;
        openCheckout();
      }
    };

    const handleError = () => {
      setStatus("error");
      setErrorMessage(
        "Unable to load Razorpay Checkout. Check your internet connection and retry."
      );
    };

    if (existingScript) {
      existingScript.addEventListener("load", handleLoad);
      existingScript.addEventListener("error", handleError);
      return () => {
        existingScript.removeEventListener("load", handleLoad);
        existingScript.removeEventListener("error", handleError);
      };
    }

    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.addEventListener("load", handleLoad);
    script.addEventListener("error", handleError);
    document.body.appendChild(script);

    return () => {
      script.removeEventListener("load", handleLoad);
      script.removeEventListener("error", handleError);
    };
  }, [openCheckout]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-8">
      <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 shadow-card">
        <div className="mb-6 flex flex-col items-center text-center">
          <span className="font-script text-4xl leading-none text-primary">
            Athang
          </span>
          <span className="mt-1 font-serif text-[11px] font-semibold uppercase tracking-[0.22em] text-accent">
            Dairy Farm
          </span>
        </div>

        <div className="rounded-lg border border-border bg-background p-4 text-center">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Wallet Top-Up Amount
          </p>
          <p className="mt-1 font-sans text-3xl font-bold text-primary tabular-nums">
            ₹{formatRupeesDisplay(amountPaise)}
          </p>
          <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-delivered-surface px-3 py-1 text-xs font-medium text-delivered">
            <Smartphone className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>UPI Intent &amp; QR Enabled</span>
          </div>
        </div>

        {status === "loading_sdk" && (
          <div className="mt-6 space-y-3" aria-busy="true">
            <div className="h-11 w-full animate-pulse rounded-md bg-muted" />
            <div className="mx-auto h-4 w-48 animate-pulse rounded bg-muted" />
          </div>
        )}

        {status === "succeeded" && (
          <div className="mt-6 space-y-4 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-delivered-surface text-delivered">
              <CheckCircle2 className="h-6 w-6" strokeWidth={1.75} />
            </div>
            <div>
              <h1 className="font-serif text-lg font-semibold text-primary">
                Payment Received
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Returning you to your Athang Passbook. If it does not open
                automatically, tap below.
              </p>
            </div>
            <a
              href={redirectUrl}
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-md bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-95"
            >
              Return to Athang App
            </a>
          </div>
        )}

        {status !== "loading_sdk" && status !== "succeeded" && (
          <div className="mt-6 space-y-3">
            {errorMessage && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-md border border-missed/20 bg-missed-surface p-3 text-sm text-missed"
              >
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  strokeWidth={1.75}
                />
                <span>{errorMessage}</span>
              </div>
            )}

            {status === "cancelled" && !errorMessage && (
              <p className="text-center text-sm text-muted-foreground">
                Checkout was closed before completing payment.
              </p>
            )}

            <button
              type="button"
              onClick={openCheckout}
              disabled={status === "opening"}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-70"
            >
              {status === "opening" ? (
                <>
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    strokeWidth={1.75}
                  />
                  <span>Opening UPI Checkout...</span>
                </>
              ) : (
                <span>Pay ₹{formatRupeesDisplay(amountPaise)} with UPI</span>
              )}
            </button>

            <a
              href={buildCallbackUrl(returnUrl, {
                status: status === "error" ? "failed" : "cancelled",
                razorpay_order_id: orderId,
              })}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-md border border-border bg-card px-4 py-2.5 text-sm font-medium text-primary hover:bg-muted/40"
            >
              <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
              <span>Return to Athang App</span>
            </a>
          </div>
        )}

        <div className="mt-6 flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
          <ShieldCheck className="h-3.5 w-3.5 text-delivered" strokeWidth={1.75} />
          <span>Secured by Razorpay &bull; Instant Wallet Credit</span>
        </div>
      </div>
    </main>
  );
}
