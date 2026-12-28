import {
  addDaysIST,
  formatServerTimeIST,
  isSubscriptionScheduledForDate,
  parseDateUTC,
} from "@athang/shared";
import { router, useFocusEffect } from "expo-router";
import {
  AlertCircle,
  CalendarOff,
  ChevronRight,
  Clock,
  Lock,
  MapPin,
  Minus,
  PauseCircle,
  Plus,
  ReceiptText,
  Sparkles,
} from "lucide-react-native";
import { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  ApiError,
  fetchProducts,
  fetchSubscriptions,
  type CutoffInfo,
  type ProductItem,
  type SubscriptionItem,
  type SubscriptionOverrideItem,
  upsertSubscriptionOverride,
} from "../../lib/api";
import { useAuth } from "../../lib/auth-context";

const SHORT_WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function getISTGreeting(serverTimeIST?: string): string {
  const iso = serverTimeIST || formatServerTimeIST(new Date());
  const hourMatch = /T(\d{2}):/.exec(iso);
  const hour = hourMatch ? Number(hourMatch[1]) : 8;
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function formatDayPill(dateStr: string): { weekday: string; dayNum: string } {
  const utc = new Date(parseDateUTC(dateStr));
  return {
    weekday: SHORT_WEEKDAYS[utc.getUTCDay()],
    dayNum: String(utc.getUTCDate()),
  };
}

function formatReadableDate(dateStr: string): string {
  const utc = new Date(parseDateUTC(dateStr));
  return `${SHORT_WEEKDAYS[utc.getUTCDay()]}, ${utc.getUTCDate()} ${SHORT_MONTHS[utc.getUTCMonth()]}`;
}

export default function CustomerHomeScreen() {
  const { profile } = useAuth();

  const [subscriptions, setSubscriptions] = useState<SubscriptionItem[]>([]);
  const [overrides, setOverrides] = useState<SubscriptionOverrideItem[]>([]);
  const [cutoff, setCutoff] = useState<CutoffInfo | null>(null);
  const [products, setProducts] = useState<ProductItem[]>([]);

  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [mutating, setMutating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadData = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    }
    setErrorMsg(null);

    try {
      const [subRes, prodRes] = await Promise.all([
        fetchSubscriptions(false),
        fetchProducts(),
      ]);

      setSubscriptions(subRes.subscriptions);
      setOverrides(subRes.overrides);
      setCutoff(subRes.cutoff);
      setProducts(prodRes.products);

      setSelectedDate((prev) => {
        if (prev && prev >= subRes.cutoff.todayDate) {
          return prev;
        }
        return subRes.cutoff.tomorrowDate;
      });
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : "Could not load your delivery schedule."
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadData(false);
    }, [loadData])
  );

  const primarySub = subscriptions[0] ?? null;

  const sevenDays = useMemo(() => {
    const start = cutoff?.todayDate;
    if (!start) return [];
    return Array.from({ length: 7 }, (_, i) => addDaysIST(start, i));
  }, [cutoff?.todayDate]);

  const activeSelectedDate =
    selectedDate ?? cutoff?.tomorrowDate ?? cutoff?.todayDate ?? "";

  const isSelectedDateEditable = Boolean(
    cutoff && activeSelectedDate >= cutoff.earliestEditableDate
  );

  const overrideMap = useMemo(() => {
    const map = new Map<string, SubscriptionOverrideItem>();
    if (!primarySub) return map;
    for (const ov of overrides) {
      if (ov.subscriptionId === primarySub.id) {
        map.set(ov.deliveryDate, ov);
      }
    }
    return map;
  }, [overrides, primarySub]);

  function getEffectiveStateForDate(dateStr: string): {
    effectiveQty: number;
    isSkippedOrPaused: boolean;
    isScheduled: boolean;
  } {
    if (!primarySub) {
      return { effectiveQty: 0, isSkippedOrPaused: false, isScheduled: false };
    }
    const ov = overrideMap.get(dateStr);
    if (ov !== undefined) {
      return {
        effectiveQty: ov.overrideQuantity,
        isSkippedOrPaused: ov.overrideQuantity === 0,
        isScheduled: ov.overrideQuantity > 0,
      };
    }

    const scheduled = isSubscriptionScheduledForDate(primarySub, dateStr);
    const isPausedWindow = Boolean(
      primarySub.status === "paused" ||
        (primarySub.pauseFrom &&
          primarySub.pauseTo &&
          dateStr >= primarySub.pauseFrom &&
          dateStr <= primarySub.pauseTo)
    );
    return {
      effectiveQty: scheduled ? primarySub.quantity : 0,
      isSkippedOrPaused: !scheduled && isPausedWindow,
      isScheduled: scheduled,
    };
  }

  const selectedState = activeSelectedDate
    ? getEffectiveStateForDate(activeSelectedDate)
    : { effectiveQty: 0, isSkippedOrPaused: false, isScheduled: false };

  async function handleUpdateOverride(nextQty: number) {
    if (!primarySub || !activeSelectedDate || mutating || !isSelectedDateEditable) {
      return;
    }

    setMutating(true);
    setErrorMsg(null);

    try {
      const res = await upsertSubscriptionOverride(primarySub.id, {
        deliveryDate: activeSelectedDate,
        overrideQuantity: nextQty,
      });

      setOverrides((prev) => {
        const filtered = prev.filter(
          (o) =>
            !(
              o.subscriptionId === primarySub.id &&
              o.deliveryDate === activeSelectedDate
            )
        );
        return [...filtered, res.override];
      });
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : "Could not update quantity. Please try again."
      );
    } finally {
      setMutating(false);
    }
  }

  const firstName =
    profile?.user.name?.trim().split(/\s+/)[0] || "Friend";
  const greeting = getISTGreeting(cutoff?.serverTimeIST);
  const societyLabel = profile?.defaultAddress
    ? `${profile.defaultAddress.societyName}, ${profile.defaultAddress.zoneName}`
    : "Thane";

  const skipButtonLabel = (() => {
    if (!activeSelectedDate || !cutoff) return "Skip Delivery";
    if (selectedState.effectiveQty === 0) return "Resume Delivery";
    if (activeSelectedDate === cutoff.tomorrowDate) return "Skip Tomorrow";
    const { weekday, dayNum } = formatDayPill(activeSelectedDate);
    return `Skip ${weekday} ${dayNum}`;
  })();

  const farmSpecials = products.slice(0, 4);

  return (
    <SafeAreaView className="flex-1 bg-background" edges={["top"]}>
      <ScrollView
        className="flex-1 px-5"
        contentContainerStyle={{ paddingBottom: 28 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void loadData(true)}
            tintColor="#1B4332"
          />
        }
      >
        <View className="max-w-md w-full self-center pt-2">
          {/* Header */}
          <View className="flex-row items-center justify-between gap-2 mb-5">
            <View>
              <Text className="font-script text-3xl text-primary leading-none">
                Athang
              </Text>
              <Text className="font-serif text-[10px] tracking-[2px] text-primary uppercase">
                DAIRY FARM
              </Text>
            </View>

            <Pressable
              onPress={() => router.push("/(tabs)/account")}
              className="flex-row items-center min-h-[44px] px-3 rounded-full bg-card border border-border max-w-[180px]"
            >
              <MapPin size={14} color="#BC6C25" strokeWidth={1.75} />
              <Text
                numberOfLines={1}
                className="font-sans-medium text-xs text-foreground ml-1.5"
              >
                {societyLabel}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => router.push("/passbook")}
              className="w-[44px] h-[44px] rounded-full bg-card border border-border items-center justify-center"
              accessibilityLabel="Monthly Passbook"
            >
              <ReceiptText size={18} color="#1B4332" strokeWidth={1.75} />
            </Pressable>
          </View>

          {/* IST Greeting */}
          <Text className="font-serif text-[26px] leading-[32px] text-foreground mb-5">
            {greeting}, {firstName}
          </Text>

          {errorMsg ? (
            <View className="flex-row items-center bg-missed-surface border border-missed/20 rounded-md px-3.5 py-3 mb-4">
              <AlertCircle size={18} color="#9B2226" strokeWidth={1.75} />
              <Text className="font-sans-medium text-xs text-missed ml-2.5 flex-1">
                {errorMsg}
              </Text>
            </View>
          ) : null}

          {/* Loading Skeleton */}
          {loading ? (
            <View>
              <View className="h-48 bg-muted rounded-xl mb-4" />
              <View className="h-16 bg-muted rounded-xl mb-4" />
              <View className="h-28 bg-muted rounded-xl" />
            </View>
          ) : primarySub ? (
            <>
              {/* Hero Card: Next Delivery */}
              <View className="bg-card border border-border rounded-xl p-5 mb-4">
                <View className="flex-row items-center justify-between mb-3">
                  <View
                    className={`flex-row items-center px-3 py-1 rounded-full ${
                      isSelectedDateEditable
                        ? "bg-paused-surface"
                        : "bg-muted"
                    }`}
                  >
                    {isSelectedDateEditable ? (
                      <Clock size={13} color="#BC6C25" strokeWidth={1.75} />
                    ) : (
                      <Lock size={13} color="#64748B" strokeWidth={1.75} />
                    )}
                    <Text
                      className={`font-sans-semibold text-[11px] ml-1.5 ${
                        isSelectedDateEditable
                          ? "text-accent"
                          : "text-muted-foreground"
                      }`}
                    >
                      {isSelectedDateEditable
                        ? cutoff?.isTomorrowEditable
                          ? "Cutoff: 10:00 PM tonight"
                          : "Editable before 10:00 PM IST"
                        : "Locked after 10:00 PM IST"}
                    </Text>
                  </View>
                </View>

                <Text className="font-sans-medium text-xs text-muted-foreground mb-1">
                  {formatReadableDate(activeSelectedDate)} • 6:00 AM
                </Text>

                <View className="flex-row items-center justify-between mt-1 mb-4">
                  <View className="flex-1 pr-3">
                    <Text className="font-serif text-xl text-foreground">
                      {primarySub.product.name}
                    </Text>
                    <Text className="font-sans text-xs text-muted-foreground mt-0.5">
                      {primarySub.product.unitLabel} • ₹{primarySub.product.price}
                    </Text>
                  </View>

                  {/* Quantity Stepper */}
                  <View className="flex-row items-center bg-background border border-border rounded-lg">
                    <Pressable
                      onPress={() =>
                        void handleUpdateOverride(
                          Math.max(0, selectedState.effectiveQty - 1)
                        )
                      }
                      disabled={
                        mutating ||
                        !isSelectedDateEditable ||
                        selectedState.effectiveQty <= 0
                      }
                      className={`w-[44px] h-[44px] items-center justify-center ${
                        mutating ||
                        !isSelectedDateEditable ||
                        selectedState.effectiveQty <= 0
                          ? "opacity-40"
                          : ""
                      }`}
                      accessibilityLabel="Decrease quantity"
                    >
                      <Minus size={18} color="#1B4332" strokeWidth={1.75} />
                    </Pressable>

                    <View className="min-w-[36px] items-center justify-center">
                      {mutating ? (
                        <ActivityIndicator size="small" color="#1B4332" />
                      ) : (
                        <Text className="font-sans-bold text-base text-foreground">
                          {selectedState.effectiveQty}
                        </Text>
                      )}
                    </View>

                    <Pressable
                      onPress={() =>
                        void handleUpdateOverride(
                          Math.min(50, selectedState.effectiveQty + 1)
                        )
                      }
                      disabled={mutating || !isSelectedDateEditable}
                      className={`w-[44px] h-[44px] items-center justify-center ${
                        mutating || !isSelectedDateEditable ? "opacity-40" : ""
                      }`}
                      accessibilityLabel="Increase quantity"
                    >
                      <Plus size={18} color="#1B4332" strokeWidth={1.75} />
                    </Pressable>
                  </View>
                </View>

                <View className="flex-row items-center justify-between pt-3 border-t border-border">
                  <Pressable
                    onPress={() =>
                      void handleUpdateOverride(
                        selectedState.effectiveQty === 0
                          ? primarySub.quantity
                          : 0
                      )
                    }
                    disabled={mutating || !isSelectedDateEditable}
                    className={`min-h-[44px] px-4 rounded-full border items-center justify-center flex-row ${
                      !isSelectedDateEditable
                        ? "border-border bg-muted opacity-50"
                        : selectedState.effectiveQty === 0
                          ? "border-primary bg-primary-container"
                          : "border-border bg-background"
                    }`}
                  >
                    <CalendarOff
                      size={14}
                      color={
                        selectedState.effectiveQty === 0 ? "#1B4332" : "#64748B"
                      }
                      strokeWidth={1.75}
                    />
                    <Text
                      className={`font-sans-semibold text-xs ml-1.5 ${
                        selectedState.effectiveQty === 0
                          ? "text-primary"
                          : "text-foreground"
                      }`}
                    >
                      {skipButtonLabel}
                    </Text>
                  </Pressable>

                  <Pressable
                    onPress={() => router.push("/(tabs)/plan")}
                    className="min-h-[44px] px-3 items-center justify-center flex-row"
                  >
                    <Text className="font-sans-semibold text-xs text-primary mr-1">
                      Edit Plan
                    </Text>
                    <ChevronRight size={15} color="#1B4332" strokeWidth={1.75} />
                  </Pressable>
                </View>
              </View>

              {/* 7-Day Interactive Strip */}
              <View className="bg-card border border-border rounded-xl p-3.5 mb-5">
                <Text className="font-sans-semibold text-[11px] uppercase tracking-wider text-muted-foreground mb-2.5 px-1">
                  Next 7 Days
                </Text>
                <View className="flex-row justify-between">
                  {sevenDays.map((dateStr) => {
                    const { weekday, dayNum } = formatDayPill(dateStr);
                    const isSelected = dateStr === activeSelectedDate;
                    const dayState = getEffectiveStateForDate(dateStr);
                    const isLocked = Boolean(
                      cutoff && dateStr < cutoff.earliestEditableDate
                    );

                    const dotColor = dayState.isScheduled
                      ? "bg-delivered"
                      : dayState.isSkippedOrPaused
                        ? "bg-accent"
                        : "bg-border-strong";

                    return (
                      <Pressable
                        key={dateStr}
                        onPress={() => setSelectedDate(dateStr)}
                        className={`flex-1 min-h-[56px] items-center justify-center rounded-lg mx-0.5 py-1.5 ${
                          isSelected
                            ? "bg-primary"
                            : isLocked
                              ? "bg-muted/60"
                              : "bg-background"
                        }`}
                      >
                        <Text
                          className={`font-sans-medium text-[10px] ${
                            isSelected
                              ? "text-primary-foreground/80"
                              : "text-muted-foreground"
                          }`}
                        >
                          {weekday}
                        </Text>
                        <Text
                          className={`font-sans-bold text-sm mt-0.5 ${
                            isSelected
                              ? "text-primary-foreground"
                              : "text-foreground"
                          }`}
                        >
                          {dayNum}
                        </Text>
                        <View
                          className={`w-1.5 h-1.5 rounded-full mt-1 ${
                            isSelected ? "bg-primary-foreground" : dotColor
                          }`}
                        />
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            </>
          ) : (
            /* Empty State */
            <View className="bg-card border border-border rounded-xl p-6 mb-5">
              <Text className="font-serif text-xl text-foreground mb-1.5">
                No active milk plan yet
              </Text>
              <Text className="font-sans text-sm text-muted-foreground mb-4">
                Start your daily A2 Kankrej milk delivery—edit or pause anytime before 10:00 PM IST.
              </Text>
              <Pressable
                onPress={() => router.push("/(tabs)/plan")}
                className="min-h-[48px] bg-primary rounded-md items-center justify-center px-5"
              >
                <Text className="font-sans-semibold text-sm text-primary-foreground">
                  Start Daily Milk Plan
                </Text>
              </Pressable>
            </View>
          )}

          {/* Quick Tiles */}
          <View className="flex-row gap-3 mb-6">
            <Pressable
              onPress={() =>
                router.push({
                  pathname: "/(tabs)/plan",
                  params: { focus: "pause" },
                })
              }
              className="flex-1 bg-card border border-border rounded-xl p-4 min-h-[76px] justify-between"
            >
              <PauseCircle size={20} color="#BC6C25" strokeWidth={1.75} />
              <Text className="font-sans-semibold text-sm text-foreground mt-2">
                Vacation Pause
              </Text>
            </Pressable>

            <Pressable
              onPress={() => router.push("/passbook")}
              className="flex-1 bg-card border border-border rounded-xl p-4 min-h-[76px] justify-between"
            >
              <ReceiptText size={20} color="#1B4332" strokeWidth={1.75} />
              <Text className="font-sans-semibold text-sm text-foreground mt-2">
                Monthly Passbook
              </Text>
            </Pressable>
          </View>

          {/* Farm Specials */}
          <View className="flex-row items-center justify-between mb-3">
            <View className="flex-row items-center">
              <Sparkles size={16} color="#BC6C25" strokeWidth={1.75} />
              <Text className="font-serif text-lg text-foreground ml-1.5">
                Farm Specials
              </Text>
            </View>
            <Pressable
              onPress={() => router.push("/(tabs)/shop")}
              className="min-h-[44px] justify-center px-1"
            >
              <Text className="font-sans-semibold text-xs text-primary">
                View All
              </Text>
            </Pressable>
          </View>

          <View className="gap-3">
            {farmSpecials.map((item) => (
              <Pressable
                key={item.id}
                onPress={() =>
                  router.push(`/product/${encodeURIComponent(item.category)}`)
                }
                className="bg-card border border-border rounded-xl p-4 flex-row items-center justify-between"
              >
                <View className="flex-1 pr-3">
                  <Text className="font-sans-semibold text-sm text-foreground">
                    {item.name}
                  </Text>
                  <Text className="font-sans text-xs text-muted-foreground mt-0.5">
                    {item.unitLabel} • ₹{item.price}
                  </Text>
                </View>

                <View className="min-h-[36px] px-3 rounded-full bg-primary-container items-center justify-center">
                  <Text className="font-sans-semibold text-xs text-primary">
                    {item.isSubscriptionEligible ? "+ Plan" : "View"}
                  </Text>
                </View>
              </Pressable>
            ))}
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
