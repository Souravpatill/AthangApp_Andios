import { router, useFocusEffect } from "expo-router";
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  CheckCircle2,
  Plus,
  ReceiptText,
} from "lucide-react-native";
import { useCallback, useState } from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AddMoneySheet } from "../components/AddMoneySheet";
import {
  ApiError,
  fetchMyTransactions,
  type WalletTransactionItem,
} from "../lib/api";
import { useAuth } from "../lib/auth-context";

function parsePaise(amountStr: string): number {
  const trimmed = amountStr.trim();
  const neg = trimmed.startsWith("-");
  const clean = neg ? trimmed.slice(1) : trimmed;
  const [r = "0", p = ""] = clean.split(".");
  const paise = Number(r) * 100 + Number(p.padEnd(2, "0").slice(0, 2));
  return neg ? -paise : paise;
}

function formatAbsRupees(paise: number): string {
  const abs = Math.abs(paise);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, "0");
  return `${whole}.${frac}`;
}

function formatISTTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
    }).format(date);
  } catch {
    return iso.slice(0, 10);
  }
}

export default function PassbookScreen() {
  const { profile, refreshProfile } = useAuth();

  const [walletBalance, setWalletBalance] = useState<string>(
    profile?.user.walletBalance ?? "0.00"
  );
  const [transactions, setTransactions] = useState<WalletTransactionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [addMoneyOpen, setAddMoneyOpen] = useState(false);

  const loadPassbook = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      setErrorMsg(null);
      try {
        const res = await fetchMyTransactions(50);
        setWalletBalance(res.walletBalance);
        setTransactions(res.transactions);
        if (isRefresh) {
          void refreshProfile();
        }
      } catch (err) {
        setErrorMsg(
          err instanceof ApiError
            ? err.message
            : "Could not load your passbook."
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [refreshProfile]
  );

  useFocusEffect(
    useCallback(() => {
      void loadPassbook(false);
    }, [loadPassbook])
  );

  function handleBack() {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(tabs)/account");
    }
  }

  const balancePaise = parsePaise(walletBalance);
  const balanceText =
    balancePaise === 0
      ? "Settled"
      : balancePaise < 0
        ? `₹${formatAbsRupees(balancePaise)} due`
        : `₹${formatAbsRupees(balancePaise)} advance`;

  const balanceColorClass =
    balancePaise < 0
      ? "text-missed"
      : balancePaise > 0
        ? "text-delivered"
        : "text-primary";

  return (
    <SafeAreaView className="flex-1 bg-background" edges={["top", "bottom"]}>
      <ScrollView
        className="flex-1 px-5"
        contentContainerStyle={{ paddingBottom: 28 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void loadPassbook(true)}
            tintColor="#1B4332"
          />
        }
      >
        <View className="max-w-md w-full self-center pt-3">
          {/* Header */}
          <View className="flex-row items-center mb-6">
            <Pressable
              onPress={handleBack}
              className="w-[44px] h-[44px] rounded-full bg-card border border-border items-center justify-center mr-3"
              accessibilityLabel="Go back"
            >
              <ArrowLeft size={18} color="#1B4332" strokeWidth={1.75} />
            </Pressable>
            <Text className="font-serif text-[24px] leading-[30px] text-foreground">
              Monthly Passbook
            </Text>
          </View>

          {errorMsg ? (
            <View className="flex-row items-center bg-missed-surface border border-missed/20 rounded-md px-3.5 py-3 mb-4">
              <AlertCircle size={18} color="#9B2226" strokeWidth={1.75} />
              <Text className="font-sans-medium text-xs text-missed ml-2.5 flex-1">
                {errorMsg}
              </Text>
            </View>
          ) : null}

          {successMsg ? (
            <View className="flex-row items-center bg-delivered-surface border border-delivered/20 rounded-md px-3.5 py-3 mb-4">
              <CheckCircle2 size={18} color="#2D6A4F" strokeWidth={1.75} />
              <Text className="font-sans-medium text-xs text-delivered ml-2.5 flex-1">
                {successMsg}
              </Text>
            </View>
          ) : null}

          {/* Hero Balance Card */}
          <View className="bg-card border border-border rounded-xl p-5 mb-5">
            <Text className="font-sans-semibold text-xs uppercase tracking-wider text-muted-foreground mb-1">
              Current Ledger Balance
            </Text>
            <Text
              className={`font-sans-bold text-3xl ${balanceColorClass}`}
              style={{ fontVariant: ["tabular-nums"] }}
            >
              {balanceText}
            </Text>
            <Text className="font-sans text-xs text-muted-foreground mt-2">
              {balancePaise < 0
                ? "Clear your due instantly via UPI or pay your Athang delivery partner."
                : "Instant UPI top-ups and morning deliveries update automatically."}
            </Text>
            <Pressable
              onPress={() => {
                setSuccessMsg(null);
                setAddMoneyOpen(true);
              }}
              className="mt-4 min-h-[44px] flex-row items-center justify-center rounded-xl bg-primary px-4 py-3"
              accessibilityLabel="Add money to wallet"
            >
              <Plus size={18} color="#FFFFFF" strokeWidth={1.75} />
              <Text className="ml-2 font-sans-semibold text-sm text-primary-foreground">
                Add Money
              </Text>
            </Pressable>
          </View>

          <Text className="font-sans-semibold text-xs uppercase tracking-wider text-muted-foreground mb-3">
            Recent Transactions
          </Text>

          {loading ? (
            <View className="gap-3">
              <View className="h-16 bg-muted rounded-xl" />
              <View className="h-16 bg-muted rounded-xl" />
              <View className="h-16 bg-muted rounded-xl" />
            </View>
          ) : transactions.length === 0 ? (
            <View className="bg-card border border-border rounded-xl p-6 items-center">
              <ReceiptText size={24} color="#64748B" strokeWidth={1.75} />
              <Text className="font-sans-semibold text-sm text-foreground mt-2.5">
                No transactions yet
              </Text>
              <Text className="font-sans text-xs text-muted-foreground text-center mt-1">
                Delivered morning orders and Cash/UPI payments recorded by Athang Dairy Farm will appear here.
              </Text>
            </View>
          ) : (
            <View className="bg-card border border-border rounded-xl divide-y divide-border overflow-hidden">
              {transactions.map((tx) => {
                const isCredit =
                  tx.type === "credit_manual" ||
                  tx.type === "credit_razorpay" ||
                  tx.type === "refund";
                const txPaise = parsePaise(tx.amount);
                const label =
                  tx.type === "credit_manual"
                    ? "Cash / UPI Payment"
                    : tx.type === "credit_razorpay"
                      ? "Online Top-Up"
                      : tx.type === "refund"
                        ? "Refund"
                        : "Morning Delivery";

                return (
                  <View
                    key={tx.id}
                    className="p-4 flex-row items-center justify-between"
                  >
                    <View className="flex-row items-center flex-1 pr-3">
                      <View
                        className={`w-9 h-9 rounded-full items-center justify-center mr-3 ${
                          isCredit ? "bg-delivered-surface" : "bg-paused-surface"
                        }`}
                      >
                        {isCredit ? (
                          <ArrowDownLeft
                            size={16}
                            color="#2D6A4F"
                            strokeWidth={1.75}
                          />
                        ) : (
                          <ArrowUpRight
                            size={16}
                            color="#BC6C25"
                            strokeWidth={1.75}
                          />
                        )}
                      </View>
                      <View className="flex-1">
                        <Text className="font-sans-semibold text-sm text-foreground">
                          {label}
                        </Text>
                        <Text
                          numberOfLines={1}
                          className="font-sans text-xs text-muted-foreground mt-0.5"
                        >
                          {tx.note || tx.paymentRef || formatISTTimestamp(tx.createdAt)}
                        </Text>
                        {tx.note || tx.paymentRef ? (
                          <Text className="font-sans text-[11px] text-muted-foreground mt-0.5">
                            {formatISTTimestamp(tx.createdAt)}
                            {tx.paymentRef ? ` • Ref: ${tx.paymentRef}` : ""}
                          </Text>
                        ) : null}
                      </View>
                    </View>

                    <Text
                      className={`font-sans-bold text-sm ${
                        isCredit ? "text-delivered" : "text-foreground"
                      }`}
                      style={{ fontVariant: ["tabular-nums"] }}
                    >
                      {isCredit ? "+" : "-"}₹{formatAbsRupees(txPaise)}
                    </Text>
                  </View>
                );
              })}
            </View>
          )}
        </View>
      </ScrollView>

      <AddMoneySheet
        visible={addMoneyOpen}
        walletBalance={walletBalance}
        latestTransactionId={transactions[0]?.id ?? null}
        onClose={() => setAddMoneyOpen(false)}
        onTopUpSettled={(result) => {
          setWalletBalance(result.walletBalance);
          setSuccessMsg(result.message);
          void loadPassbook(true);
        }}
      />
    </SafeAreaView>
  );
}
