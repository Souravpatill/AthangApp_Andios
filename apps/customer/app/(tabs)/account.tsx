import { router } from "expo-router";
import {
  ChevronRight,
  LogOut,
  MapPin,
  Phone,
  ReceiptText,
  User,
} from "lucide-react-native";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "../../lib/auth-context";

export default function AccountScreen() {
  const { profile, signOut } = useAuth();
  const user = profile?.user;
  const addr = profile?.defaultAddress;
  const balance = Number(user?.walletBalance ?? "0").toFixed(2);

  return (
    <SafeAreaView className="flex-1 bg-background" edges={["top"]}>
      <ScrollView
        className="flex-1 px-5"
        contentContainerStyle={{ paddingBottom: 28 }}
      >
        <View className="max-w-md w-full self-center pt-4">
          <Text className="font-serif text-[26px] leading-[32px] text-foreground mb-5">
            Account
          </Text>

          {/* Profile Card */}
          <View className="bg-card border border-border rounded-xl p-5 mb-4">
            <View className="flex-row items-center mb-3">
              <View className="w-11 h-11 rounded-full bg-primary-container items-center justify-center mr-3">
                <User size={20} color="#1B4332" strokeWidth={1.75} />
              </View>
              <View className="flex-1">
                <Text className="font-sans-semibold text-base text-foreground">
                  {user?.name ?? "Athang Member"}
                </Text>
                <Text className="font-sans text-xs text-muted-foreground">
                  {user?.email ??
                    (user?.phone ? `+91 ${user.phone}` : "Athang Subscriber")}
                </Text>
              </View>
            </View>

            {user?.phone ? (
              <View className="flex-row items-center pt-3 border-t border-border">
                <Phone size={15} color="#64748B" strokeWidth={1.75} />
                <Text className="font-sans text-sm text-foreground ml-2">
                  +91 {user.phone}
                </Text>
              </View>
            ) : null}
          </View>

          {/* Address Card */}
          {addr ? (
            <View className="bg-card border border-border rounded-xl p-5 mb-4">
              <View className="flex-row items-center mb-2">
                <MapPin size={16} color="#BC6C25" strokeWidth={1.75} />
                <Text className="font-sans-semibold text-xs uppercase tracking-wider text-accent ml-1.5">
                  Delivery Address
                </Text>
              </View>
              <Text className="font-sans-semibold text-sm text-foreground">
                {addr.flatNo}
                {addr.wing ? `, ${addr.wing}` : ""}, {addr.societyName}
              </Text>
              <Text className="font-sans text-xs text-muted-foreground mt-0.5">
                {addr.zoneName} — {addr.pincode}
              </Text>
              {addr.deliveryNote ? (
                <Text className="font-sans text-xs text-muted-strong mt-2">
                  Note: {addr.deliveryNote}
                </Text>
              ) : null}
            </View>
          ) : null}

          {/* Passbook Link */}
          <Pressable
            onPress={() => router.push("/passbook")}
            className="bg-card border border-border rounded-xl p-4 flex-row items-center justify-between mb-6 min-h-[56px]"
          >
            <View className="flex-row items-center">
              <ReceiptText size={18} color="#1B4332" strokeWidth={1.75} />
              <View className="ml-3">
                <Text className="font-sans-semibold text-sm text-foreground">
                  Monthly Passbook
                </Text>
                <Text className="font-sans text-xs text-muted-foreground">
                  Balance: ₹{balance}
                </Text>
              </View>
            </View>
            <ChevronRight size={18} color="#64748B" strokeWidth={1.75} />
          </Pressable>

          {/* Sign Out */}
          <Pressable
            onPress={() => void signOut()}
            className="min-h-[48px] border border-border bg-card rounded-md flex-row items-center justify-center px-5"
          >
            <LogOut size={16} color="#9B2226" strokeWidth={1.75} />
            <Text className="font-sans-semibold text-sm text-missed ml-2">
              Sign Out
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
