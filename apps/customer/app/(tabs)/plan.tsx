import {
  getEarliestEditableDateIST,
  type SubscriptionFrequency,
} from "@athang/shared";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Minus,
  PauseCircle,
  Plus,
} from "lucide-react-native";
import { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { WebSafeDatePickerModal } from "../../components/WebSafeDatePickerModal";
import {
  ApiError,
  createSubscription,
  fetchProducts,
  fetchSubscriptions,
  type CutoffInfo,
  type ProductItem,
  type SubscriptionItem,
  updateMe,
  updateSubscription,
} from "../../lib/api";
import { useAuth } from "../../lib/auth-context";

const FREQUENCY_OPTIONS: Array<{
  key: Exclude<SubscriptionFrequency, "weekends">;
  label: string;
  subtitle: string;
}> = [
  { key: "daily", label: "Daily", subtitle: "Every morning" },
  { key: "alternate", label: "Alternate Days", subtitle: "Every 2nd day" },
  { key: "weekdays", label: "Weekdays", subtitle: "Mon – Fri" },
  { key: "custom", label: "Custom Days", subtitle: "Pick specific days" },
];

// 0 = Sunday ... 6 = Saturday (matches @athang/shared customDays)
const DAY_CHIPS: Array<{ index: number; short: string }> = [
  { index: 0, short: "S" },
  { index: 1, short: "M" },
  { index: 2, short: "T" },
  { index: 3, short: "W" },
  { index: 4, short: "T" },
  { index: 5, short: "F" },
  { index: 6, short: "S" },
];

export default function MilkPlanScreen() {
  const { productId: paramProductId } = useLocalSearchParams<{
    productId?: string;
    focus?: string;
  }>();
  const { profile, setProfileData } = useAuth();

  const [existingSub, setExistingSub] = useState<SubscriptionItem | null>(null);
  const [eligibleProducts, setEligibleProducts] = useState<ProductItem[]>([]);
  const [selectedProductId, setSelectedProductId] = useState<string>("");
  const [cutoff, setCutoff] = useState<CutoffInfo | null>(null);

  const [quantity, setQuantity] = useState(1);
  const [frequency, setFrequency] = useState<SubscriptionFrequency>("daily");
  const [customDays, setCustomDays] = useState<number[]>([1, 3, 5]);

  const [pauseEnabled, setPauseEnabled] = useState(false);
  const [pauseFrom, setPauseFrom] = useState<string | null>(null);
  const [pauseTo, setPauseTo] = useState<string | null>(null);
  const [pickerTarget, setPickerTarget] = useState<"from" | "to" | null>(null);

  const [deliveryNote, setDeliveryNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const earliestEditableDate =
    cutoff?.earliestEditableDate ?? getEarliestEditableDateIST(new Date());

  const loadPlan = useCallback(async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const [subRes, prodRes] = await Promise.all([
        fetchSubscriptions(false),
        fetchProducts(),
      ]);

      setCutoff(subRes.cutoff);

      const subProducts = prodRes.products.filter(
        (p) => p.isSubscriptionEligible && p.inStock
      );
      setEligibleProducts(subProducts);

      const current = subRes.subscriptions[0] ?? null;
      setExistingSub(current);

      if (current) {
        setSelectedProductId(current.productId);
        setQuantity(current.quantity);
        setFrequency(current.frequency);
        if (current.customDays && current.customDays.length > 0) {
          setCustomDays(current.customDays);
        }
        const hasPause = Boolean(current.pauseFrom && current.pauseTo);
        setPauseEnabled(hasPause);
        setPauseFrom(current.pauseFrom);
        setPauseTo(current.pauseTo);
      } else {
        const matchedParam = subProducts.find((p) => p.id === paramProductId);
        setSelectedProductId(matchedParam?.id ?? subProducts[0]?.id ?? "");
        setQuantity(1);
        setFrequency("daily");
        setPauseEnabled(false);
        setPauseFrom(null);
        setPauseTo(null);
      }

      setDeliveryNote(profile?.defaultAddress?.deliveryNote ?? "");
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? err.message : "Could not load your milk plan."
      );
    } finally {
      setLoading(false);
    }
  }, [paramProductId, profile?.defaultAddress?.deliveryNote]);

  useFocusEffect(
    useCallback(() => {
      void loadPlan();
    }, [loadPlan])
  );

  const selectedProduct = useMemo(
    () => eligibleProducts.find((p) => p.id === selectedProductId) ?? null,
    [eligibleProducts, selectedProductId]
  );

  function toggleCustomDay(dayIdx: number) {
    setCustomDays((prev) => {
      if (prev.includes(dayIdx)) {
        if (prev.length === 1) return prev; // Keep at least 1 day selected
        return prev.filter((d) => d !== dayIdx);
      }
      return [...prev, dayIdx].sort((a, b) => a - b);
    });
  }

  function handleTogglePause(enabled: boolean) {
    setPauseEnabled(enabled);
    setErrorMsg(null);
    if (enabled) {
      setPauseFrom((prev) => prev ?? earliestEditableDate);
      setPauseTo((prev) => prev ?? earliestEditableDate);
    } else {
      setPauseFrom(null);
      setPauseTo(null);
    }
  }

  async function handleSave() {
    if (saving) return;
    setErrorMsg(null);
    setSuccessMsg(null);

    if (frequency === "custom" && customDays.length === 0) {
      setErrorMsg("Select at least one day for Custom Days.");
      return;
    }

    if (pauseEnabled && (!pauseFrom || !pauseTo)) {
      setErrorMsg("Select both From Date and To Date for your vacation pause.");
      return;
    }

    setSaving(true);
    try {
      if (existingSub) {
        await updateSubscription(existingSub.id, {
          quantity,
          frequency,
          customDays: frequency === "custom" ? customDays : null,
          status: "active",
          pauseFrom: pauseEnabled ? pauseFrom : null,
          pauseTo: pauseEnabled ? pauseTo : null,
        });
      } else {
        const addressId = profile?.defaultAddress?.id;
        if (!selectedProductId || !addressId) {
          setErrorMsg("Please select a milk pack and delivery address.");
          return;
        }
        await createSubscription({
          productId: selectedProductId,
          addressId,
          quantity,
          frequency,
          customDays: frequency === "custom" ? customDays : null,
        });
      }

      // Update delivery instructions if changed, spreading all required address fields
      const existingAddr = profile?.defaultAddress;
      const trimmedNote = deliveryNote.trim();
      const prevNote = (existingAddr?.deliveryNote ?? "").trim();

      if (existingAddr && trimmedNote !== prevNote) {
        const updatedMe = await updateMe({
          address: {
            pincode: existingAddr.pincode,
            societyName: existingAddr.societyName,
            wing: existingAddr.wing ?? undefined,
            flatNo: existingAddr.flatNo,
            landmark: existingAddr.landmark ?? undefined,
            deliveryNote: trimmedNote || undefined,
          },
        });
        setProfileData(updatedMe);
      }

      await loadPlan();
      setSuccessMsg("Milk plan saved. Updates apply from your next eligible delivery.");
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : "Could not save your milk plan. Please try again."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <SafeAreaView className="flex-1 bg-background" edges={["top"]}>
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView
          className="flex-1 px-5"
          contentContainerStyle={{ paddingBottom: 24 }}
          keyboardShouldPersistTaps="handled"
        >
          <View className="max-w-md w-full self-center pt-4">
            <Text className="font-serif text-[26px] leading-[32px] text-foreground mb-1">
              {existingSub ? "My Milk Plan" : "Start Daily Milk Plan"}
            </Text>
            <Text className="font-sans text-xs text-muted-foreground mb-5">
              Changes made before 10:00 PM IST take effect from tomorrow morning.
            </Text>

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

            {loading ? (
              <View>
                <View className="h-28 bg-muted rounded-xl mb-4" />
                <View className="h-44 bg-muted rounded-xl mb-4" />
                <View className="h-32 bg-muted rounded-xl" />
              </View>
            ) : (
              <>
                {/* Pack Selector (when creating first subscription) or Active Pack Header */}
                {!existingSub && eligibleProducts.length > 0 ? (
                  <View className="bg-card border border-border rounded-xl p-5 mb-4">
                    <Text className="font-sans-semibold text-xs uppercase tracking-wider text-muted-foreground mb-3">
                      Select A2 Milk Pack
                    </Text>
                    <View className="flex-row gap-2.5">
                      {eligibleProducts.map((prod) => {
                        const isSelected = prod.id === selectedProductId;
                        return (
                          <Pressable
                            key={prod.id}
                            onPress={() => setSelectedProductId(prod.id)}
                            className={`flex-1 min-h-[56px] rounded-lg p-3 border ${
                              isSelected
                                ? "border-2 border-primary bg-primary-container/40"
                                : "border-border bg-background"
                            }`}
                          >
                            <Text className="font-sans-semibold text-sm text-foreground">
                              {prod.unitLabel}
                            </Text>
                            <Text className="font-sans text-xs text-muted-foreground mt-0.5">
                              ₹{prod.price}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                ) : null}

                {/* Quantity Card */}
                <View className="bg-card border border-border rounded-xl p-5 mb-4 flex-row items-center justify-between">
                  <View className="flex-1 pr-3">
                    <Text className="font-serif text-lg text-foreground">
                      {existingSub?.product.name ??
                        selectedProduct?.name ??
                        "Pure A2 Milk"}
                    </Text>
                    <Text className="font-sans text-xs text-muted-foreground mt-0.5">
                      {existingSub?.product.unitLabel ??
                        selectedProduct?.unitLabel ??
                        "500ml"}{" "}
                      • ₹
                      {existingSub?.product.price ??
                        selectedProduct?.price ??
                        "0.00"}{" "}
                      per pack
                    </Text>
                  </View>

                  <View className="flex-row items-center bg-background border border-border rounded-lg">
                    <Pressable
                      onPress={() => setQuantity((q) => Math.max(1, q - 1))}
                      disabled={quantity <= 1 || saving}
                      className={`w-[44px] h-[44px] items-center justify-center ${
                        quantity <= 1 ? "opacity-40" : ""
                      }`}
                      accessibilityLabel="Decrease quantity"
                    >
                      <Minus size={18} color="#1B4332" strokeWidth={1.75} />
                    </Pressable>
                    <Text className="font-sans-bold text-base text-foreground min-w-[32px] text-center">
                      {quantity}
                    </Text>
                    <Pressable
                      onPress={() => setQuantity((q) => Math.min(50, q + 1))}
                      disabled={saving}
                      className="w-[44px] h-[44px] items-center justify-center"
                      accessibilityLabel="Increase quantity"
                    >
                      <Plus size={18} color="#1B4332" strokeWidth={1.75} />
                    </Pressable>
                  </View>
                </View>

                {/* Delivery Frequency 2x2 Grid */}
                <View className="bg-card border border-border rounded-xl p-5 mb-4">
                  <Text className="font-sans-semibold text-xs uppercase tracking-wider text-muted-foreground mb-3">
                    Delivery Frequency
                  </Text>

                  <View className="flex-row flex-wrap -mx-1.5">
                    {FREQUENCY_OPTIONS.map((opt) => {
                      const isSelected = frequency === opt.key;
                      return (
                        <View key={opt.key} className="w-1/2 px-1.5 mb-3">
                          <Pressable
                            onPress={() => setFrequency(opt.key)}
                            className={`min-h-[60px] rounded-lg p-3 border justify-center ${
                              isSelected
                                ? "border-2 border-primary bg-primary-container/40"
                                : "border-border bg-background"
                            }`}
                          >
                            <Text className="font-sans-semibold text-sm text-foreground">
                              {opt.label}
                            </Text>
                            <Text className="font-sans text-[11px] text-muted-foreground mt-0.5">
                              {opt.subtitle}
                            </Text>
                          </Pressable>
                        </View>
                      );
                    })}
                  </View>

                  {/* Expandable 7-chip row on Custom Days */}
                  {frequency === "custom" ? (
                    <View className="pt-2 border-t border-border">
                      <Text className="font-sans-medium text-xs text-muted-foreground mb-2.5">
                        Select delivery days (Sun – Sat)
                      </Text>
                      <View className="flex-row justify-between">
                        {DAY_CHIPS.map((chip) => {
                          const active = customDays.includes(chip.index);
                          return (
                            <Pressable
                              key={chip.index}
                              onPress={() => toggleCustomDay(chip.index)}
                              className={`w-[40px] h-[44px] rounded-full items-center justify-center border ${
                                active
                                  ? "bg-primary border-primary"
                                  : "bg-background border-border"
                              }`}
                            >
                              <Text
                                className={`font-sans-semibold text-xs ${
                                  active
                                    ? "text-primary-foreground"
                                    : "text-foreground"
                                }`}
                              >
                                {chip.short}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                  ) : null}
                </View>

                {/* Vacation Pause Card */}
                {existingSub ? (
                  <View className="bg-card border border-border rounded-xl p-5 mb-4">
                    <View className="flex-row items-center justify-between">
                      <View className="flex-row items-center flex-1 pr-3">
                        <PauseCircle
                          size={20}
                          color="#BC6C25"
                          strokeWidth={1.75}
                        />
                        <View className="ml-2.5">
                          <Text className="font-sans-semibold text-sm text-foreground">
                            Pause Deliveries
                          </Text>
                          <Text className="font-sans text-xs text-muted-foreground">
                            Going out of town? Set vacation dates
                          </Text>
                        </View>
                      </View>
                      <Switch
                        value={pauseEnabled}
                        onValueChange={handleTogglePause}
                        trackColor={{ false: "#CBD5E1", true: "#1B4332" }}
                        thumbColor="#FFFFFF"
                      />
                    </View>

                    {pauseEnabled ? (
                      <View className="mt-4 pt-4 border-t border-border">
                        <View className="flex-row gap-3 mb-3">
                          <Pressable
                            onPress={() => setPickerTarget("from")}
                            className="flex-1 bg-background border border-border rounded-md p-3 min-h-[48px]"
                          >
                            <Text className="font-sans text-[11px] text-muted-foreground">
                              From Date
                            </Text>
                            <View className="flex-row items-center mt-1">
                              <Calendar
                                size={14}
                                color="#1B4332"
                                strokeWidth={1.75}
                              />
                              <Text className="font-sans-semibold text-xs text-foreground ml-1.5">
                                {pauseFrom ?? "Select"}
                              </Text>
                            </View>
                          </Pressable>

                          <Pressable
                            onPress={() => setPickerTarget("to")}
                            className="flex-1 bg-background border border-border rounded-md p-3 min-h-[48px]"
                          >
                            <Text className="font-sans text-[11px] text-muted-foreground">
                              To Date
                            </Text>
                            <View className="flex-row items-center mt-1">
                              <Calendar
                                size={14}
                                color="#1B4332"
                                strokeWidth={1.75}
                              />
                              <Text className="font-sans-semibold text-xs text-foreground ml-1.5">
                                {pauseTo ?? "Select"}
                              </Text>
                            </View>
                          </Pressable>
                        </View>

                        <View className="bg-paused-surface rounded-full px-3 py-1.5 self-start">
                          <Text className="font-sans-medium text-xs text-accent">
                            No milk will be billed during paused dates
                          </Text>
                        </View>
                      </View>
                    ) : null}
                  </View>
                ) : null}

                {/* Delivery Instructions */}
                <View className="bg-card border border-border rounded-xl p-5">
                  <Text className="font-sans-semibold text-xs uppercase tracking-wider text-muted-foreground mb-2">
                    Morning Delivery Instructions
                  </Text>
                  <TextInput
                    className="bg-background border border-border rounded-md px-3.5 py-3 min-h-[68px] font-sans text-sm text-foreground"
                    placeholder="Leave in milk bag outside flat / Do not ring bell"
                    placeholderTextColor="#94A3B8"
                    value={deliveryNote}
                    onChangeText={setDeliveryNote}
                    multiline
                    textAlignVertical="top"
                    editable={!saving}
                  />
                </View>
              </>
            )}
          </View>
        </ScrollView>

        {/* Sticky Bottom CTA */}
        <View className="bg-background border-t border-border px-5 py-3.5">
          <View className="max-w-md w-full self-center">
            <Pressable
              onPress={() => void handleSave()}
              disabled={saving || loading}
              className={`min-h-[48px] rounded-md items-center justify-center px-5 ${
                saving || loading ? "bg-primary/60" : "bg-primary"
              }`}
            >
              {saving ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <Text className="font-sans-semibold text-base text-primary-foreground">
                  {existingSub
                    ? "Save Subscription Changes"
                    : "Start Daily Milk Plan"}
                </Text>
              )}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>

      <WebSafeDatePickerModal
        visible={pickerTarget !== null}
        title={
          pickerTarget === "from" ? "Pause From Date" : "Pause To Date"
        }
        selectedDate={pickerTarget === "from" ? pauseFrom : pauseTo}
        minDate={
          pickerTarget === "to" && pauseFrom && pauseFrom > earliestEditableDate
            ? pauseFrom
            : earliestEditableDate
        }
        onSelect={(date) => {
          if (pickerTarget === "from") {
            setPauseFrom(date);
            if (!pauseTo || pauseTo < date) {
              setPauseTo(date);
            }
          } else if (pickerTarget === "to") {
            setPauseTo(date);
          }
        }}
        onClose={() => setPickerTarget(null)}
      />
    </SafeAreaView>
  );
}
