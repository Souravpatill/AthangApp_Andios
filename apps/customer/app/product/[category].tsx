import { router, useLocalSearchParams } from "expo-router";
import {
  AlertCircle,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Droplets,
  Leaf,
  ShieldCheck,
  Snowflake,
} from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  ApiError,
  fetchProducts,
  type ProductCategory,
  type ProductItem,
} from "../../lib/api";

const CATEGORY_TITLES: Record<ProductCategory, string> = {
  milk: "Pure A2 Kankrej Milk",
  ghee: "Bilona A2 Desi Ghee",
  butter: "Cultured A2 White Butter",
};

const CATEGORY_SUBTITLES: Record<ProductCategory, string> = {
  milk: "Raw, unprocessed, single-herd A2 milk chilled to 4°C within 30 minutes of milking.",
  ghee: "Hand-churned from cultured A2 curd using the traditional Bilona method in small batches.",
  butter: "Freshly churned white makhan with zero salt, preservatives, or artificial cultures.",
};

export default function ProductDetailScreen() {
  const { category: rawCategory } = useLocalSearchParams<{
    category: string;
  }>();
  const category = (decodeURIComponent(rawCategory || "milk") as ProductCategory);

  const [variants, setVariants] = useState<ProductItem[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [aboutOpen, setAboutOpen] = useState(false);
  const [nutritionOpen, setNutritionOpen] = useState(false);
  const [orderOnceNotice, setOrderOnceNotice] = useState(false);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    setErrorMsg(null);

    fetchProducts()
      .then((res) => {
        if (!mounted) return;
        const matching = res.products.filter((p) => p.category === category);
        setVariants(matching);
        setSelectedId(matching[0]?.id ?? "");
      })
      .catch((err) => {
        if (!mounted) return;
        setErrorMsg(
          err instanceof ApiError ? err.message : "Could not load product."
        );
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [category]);

  const selectedProduct = useMemo(
    () => variants.find((v) => v.id === selectedId) ?? variants[0] ?? null,
    [variants, selectedId]
  );

  function handleBack() {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(tabs)/shop");
    }
  }

  return (
    <SafeAreaView className="flex-1 bg-background" edges={["top", "bottom"]}>
      <ScrollView
        className="flex-1 px-5"
        contentContainerStyle={{ paddingBottom: 24 }}
      >
        <View className="max-w-md w-full self-center pt-3">
          {/* Top Bar */}
          <View className="flex-row items-center mb-4">
            <Pressable
              onPress={handleBack}
              className="w-[44px] h-[44px] rounded-full bg-card border border-border items-center justify-center mr-3"
              accessibilityLabel="Go back"
            >
              <ArrowLeft size={18} color="#1B4332" strokeWidth={1.75} />
            </Pressable>
            <Text className="font-sans-semibold text-sm text-muted-foreground uppercase tracking-wider">
              Athang Farm Craft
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

          {/* Styled Hero Card */}
          <View className="bg-primary rounded-xl p-6 mb-5">
            <View className="flex-row items-center self-start bg-delivered-surface rounded-full px-3 py-1 mb-4">
              <Leaf size={13} color="#2D6A4F" strokeWidth={1.75} />
              <Text className="font-sans-semibold text-[11px] text-delivered ml-1.5">
                100% Pasture-Fed
              </Text>
            </View>

            <Text className="font-serif text-[26px] leading-[32px] text-primary-foreground mb-2">
              {CATEGORY_TITLES[category] ?? selectedProduct?.name ?? "Pure A2 Dairy"}
            </Text>
            <Text className="font-sans text-sm text-primary-foreground/85 leading-relaxed">
              {CATEGORY_SUBTITLES[category] ??
                "Fresh from our Wada pastures to your Thane doorstep."}
            </Text>
          </View>

          {loading ? (
            <View>
              <View className="h-24 bg-muted rounded-xl mb-4" />
              <View className="h-20 bg-muted rounded-xl" />
            </View>
          ) : (
            <>
              {/* Pack Size Selector */}
              <Text className="font-sans-semibold text-xs uppercase tracking-wider text-muted-foreground mb-2.5">
                Select Pack Size
              </Text>
              <View className="flex-row flex-wrap gap-2.5 mb-5">
                {variants.map((variant) => {
                  const isSelected = variant.id === selectedProduct?.id;
                  return (
                    <Pressable
                      key={variant.id}
                      onPress={() => setSelectedId(variant.id)}
                      className={`min-w-[110px] flex-1 min-h-[68px] rounded-xl p-3.5 border justify-between ${
                        isSelected
                          ? "border-2 border-primary bg-card"
                          : "border-border bg-card"
                      }`}
                    >
                      <Text className="font-sans-semibold text-sm text-foreground">
                        {variant.unitLabel}
                      </Text>
                      <Text className="font-sans-bold text-base text-primary mt-1">
                        ₹{variant.price}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {/* 3-Pillar Trust Bar */}
              <View className="bg-card border border-border rounded-xl p-4 flex-row justify-between mb-5">
                <View className="flex-1 items-center px-1">
                  <ShieldCheck size={18} color="#1B4332" strokeWidth={1.75} />
                  <Text className="font-sans-medium text-[11px] text-foreground text-center mt-1.5">
                    A2 Beta-Casein
                  </Text>
                </View>
                <View className="w-[1px] bg-border" />
                <View className="flex-1 items-center px-1">
                  <Droplets size={18} color="#1B4332" strokeWidth={1.75} />
                  <Text className="font-sans-medium text-[11px] text-foreground text-center mt-1.5">
                    Zero Preservatives
                  </Text>
                </View>
                <View className="w-[1px] bg-border" />
                <View className="flex-1 items-center px-1">
                  <Snowflake size={18} color="#1B4332" strokeWidth={1.75} />
                  <Text className="font-sans-medium text-[11px] text-foreground text-center mt-1.5">
                    4°C Cold Chain
                  </Text>
                </View>
              </View>

              {/* Collapsible Accordions */}
              <View className="bg-card border border-border rounded-xl overflow-hidden mb-4">
                <Pressable
                  onPress={() => setAboutOpen((o) => !o)}
                  className="min-h-[52px] px-4 py-3.5 flex-row items-center justify-between"
                >
                  <Text className="font-sans-semibold text-sm text-foreground">
                    About Our Kankrej Cows
                  </Text>
                  {aboutOpen ? (
                    <ChevronUp size={18} color="#64748B" strokeWidth={1.75} />
                  ) : (
                    <ChevronDown size={18} color="#64748B" strokeWidth={1.75} />
                  )}
                </Pressable>
                {aboutOpen ? (
                  <View className="px-4 pb-4">
                    <Text className="font-sans text-xs text-muted-foreground leading-relaxed">
                      Indigenous Kankrej cows graze freely on our chemical-free Wada pastures, producing naturally rich A2 beta-casein milk without synthetic hormones.
                    </Text>
                  </View>
                ) : null}

                <View className="h-[1px] bg-border" />

                <Pressable
                  onPress={() => setNutritionOpen((o) => !o)}
                  className="min-h-[52px] px-4 py-3.5 flex-row items-center justify-between"
                >
                  <Text className="font-sans-semibold text-sm text-foreground">
                    Nutritional Facts (per 100ml)
                  </Text>
                  {nutritionOpen ? (
                    <ChevronUp size={18} color="#64748B" strokeWidth={1.75} />
                  ) : (
                    <ChevronDown size={18} color="#64748B" strokeWidth={1.75} />
                  )}
                </Pressable>
                {nutritionOpen ? (
                  <View className="px-4 pb-4">
                    <Text className="font-sans text-xs text-muted-foreground">
                      Energy: 72 kcal • Protein: 3.4 g • Milk Fat: 4.5 g • Calcium: 120 mg
                    </Text>
                  </View>
                ) : null}
              </View>

              {orderOnceNotice ? (
                <View className="bg-paused-surface border border-accent/20 rounded-md px-3.5 py-3">
                  <Text className="font-sans-medium text-xs text-accent">
                    One-time orders are coming in Phase 2. You can start a daily plan and pause or adjust anytime before 10:00 PM IST.
                  </Text>
                </View>
              ) : null}
            </>
          )}
        </View>
      </ScrollView>

      {/* Sticky Bottom CTA Bar */}
      <View className="bg-card border-t border-border px-5 py-3.5">
        <View className="max-w-md w-full self-center flex-row gap-3">
          <Pressable
            onPress={() => setOrderOnceNotice(true)}
            className="flex-1 min-h-[48px] rounded-md border border-border bg-background items-center justify-center px-3"
          >
            <Text className="font-sans-semibold text-sm text-foreground">
              Order Once
            </Text>
          </Pressable>

          <Pressable
            disabled={
              !selectedProduct ||
              !selectedProduct.isSubscriptionEligible ||
              !selectedProduct.inStock
            }
            onPress={() => {
              if (!selectedProduct) return;
              router.push({
                pathname: "/(tabs)/plan",
                params: { productId: selectedProduct.id },
              });
            }}
            className={`flex-1 min-h-[48px] rounded-md items-center justify-center px-3 ${
              selectedProduct?.isSubscriptionEligible && selectedProduct.inStock
                ? "bg-primary"
                : "bg-muted"
            }`}
          >
            <Text
              className={`font-sans-semibold text-sm text-center ${
                selectedProduct?.isSubscriptionEligible &&
                selectedProduct.inStock
                  ? "text-primary-foreground"
                  : "text-muted-foreground"
              }`}
            >
              {!selectedProduct?.isSubscriptionEligible
                ? "Phase 2 — Coming Soon"
                : !selectedProduct.inStock
                  ? "Out of Stock"
                  : "Start Daily Plan"}
            </Text>
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}
