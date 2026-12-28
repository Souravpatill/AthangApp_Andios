import { router } from "expo-router";
import { ArrowLeft, ReceiptText } from "lucide-react-native";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "../lib/auth-context";

export default function PassbookScreen() {
  const { profile } = useAuth();
  const balance = Number(profile?.user.walletBalance ?? "0").toFixed(2);

  function handleBack() {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(tabs)/account");
    }
  }

  return (
    <SafeAreaView className="flex-1 bg-background" edges={["top", "bottom"]}>
      <ScrollView
        className="flex-1 px-5"
        contentContainerStyle={{ paddingBottom: 28 }}
      >
        <View className="max-w-md w-full self-center pt-3">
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

          <View className="bg-card border border-border rounded-xl p-5 mb-4">
            <Text className="font-sans-semibold text-xs uppercase tracking-wider text-muted-foreground mb-1">
              Current Ledger Balance
            </Text>
            <Text className="font-sans-bold text-3xl text-primary">
              ₹{balance}
            </Text>
            <Text className="font-sans text-xs text-muted-foreground mt-2">
              Cash & UPI payments recorded by Athang Dairy Farm appear here.
            </Text>
          </View>

          <View className="bg-paused-surface border border-accent/20 rounded-xl p-5 flex-row items-start">
            <ReceiptText size={20} color="#BC6C25" strokeWidth={1.75} />
            <View className="ml-3 flex-1">
              <Text className="font-sans-semibold text-sm text-foreground mb-1">
                Detailed Ledger & Online Top-Up (Phase 2)
              </Text>
              <Text className="font-sans text-xs text-muted-foreground leading-relaxed">
                Itemized morning delivery debits and online Razorpay/UPI top-ups are coming in Phase 2. For now, your daily milk deliveries are logged directly by the farm.
              </Text>
            </View>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
