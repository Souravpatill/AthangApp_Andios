import { router, useFocusEffect } from "expo-router";
import { AlertCircle, ChevronRight, ShoppingBag } from "lucide-react-native";
import { useCallback, useMemo, useState } from "react";
import {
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
  type ProductCategory,
  type ProductItem,
} from "../../lib/api";

const CATEGORY_LABELS: Record<ProductCategory, string> = {
  milk: "Pure A2 Milk",
  ghee: "A2 Desi Ghee",
  butter: "A2 White Butter",
};

export default function ShopScreen() {
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadProducts = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    setErrorMsg(null);
    try {
      const res = await fetchProducts();
      setProducts(res.products);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? err.message : "Could not load farm catalog."
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadProducts(false);
    }, [loadProducts])
  );

  const grouped = useMemo(() => {
    const order: ProductCategory[] = ["milk", "ghee", "butter"];
    return order
      .map((cat) => ({
        category: cat,
        title: CATEGORY_LABELS[cat],
        items: products.filter((p) => p.category === cat),
      }))
      .filter((g) => g.items.length > 0);
  }, [products]);

  return (
    <SafeAreaView className="flex-1 bg-background" edges={["top"]}>
      <ScrollView
        className="flex-1 px-5"
        contentContainerStyle={{ paddingBottom: 28 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void loadProducts(true)}
            tintColor="#1B4332"
          />
        }
      >
        <View className="max-w-md w-full self-center pt-4">
          <Text className="font-serif text-[26px] leading-[32px] text-foreground mb-1">
            Farm Shop
          </Text>
          <Text className="font-sans text-xs text-muted-foreground mb-5">
            Single-origin Kankrej A2 dairy crafted fresh at our Wada farm.
          </Text>

          {errorMsg ? (
            <View className="flex-row items-center bg-missed-surface border border-missed/20 rounded-md px-3.5 py-3 mb-4">
              <AlertCircle size={18} color="#9B2226" strokeWidth={1.75} />
              <Text className="font-sans-medium text-xs text-missed ml-2.5 flex-1">
                {errorMsg}
              </Text>
            </View>
          ) : null}

          {loading ? (
            <View>
              <View className="h-28 bg-muted rounded-xl mb-4" />
              <View className="h-28 bg-muted rounded-xl mb-4" />
              <View className="h-28 bg-muted rounded-xl" />
            </View>
          ) : grouped.length === 0 ? (
            <View className="bg-card border border-border rounded-xl p-6 items-center">
              <ShoppingBag size={24} color="#64748B" strokeWidth={1.75} />
              <Text className="font-sans-medium text-sm text-muted-foreground mt-2">
                No products available right now.
              </Text>
            </View>
          ) : (
            <View className="gap-5">
              {grouped.map((group) => (
                <View key={group.category}>
                  <Text className="font-serif text-lg text-foreground mb-2.5">
                    {group.title}
                  </Text>
                  <View className="gap-2.5">
                    {group.items.map((item) => (
                      <Pressable
                        key={item.id}
                        onPress={() =>
                          router.push(
                            `/product/${encodeURIComponent(item.category)}`
                          )
                        }
                        className="bg-card border border-border rounded-xl p-4 flex-row items-center justify-between min-h-[68px]"
                      >
                        <View className="flex-1 pr-3">
                          <Text className="font-sans-semibold text-sm text-foreground">
                            {item.name}
                          </Text>
                          <Text className="font-sans text-xs text-muted-foreground mt-0.5">
                            {item.unitLabel} • ₹{item.price}
                            {!item.inStock ? " • Out of Stock" : ""}
                          </Text>
                        </View>
                        <ChevronRight
                          size={18}
                          color="#64748B"
                          strokeWidth={1.75}
                        />
                      </Pressable>
                    ))}
                  </View>
                </View>
              ))}
            </View>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
