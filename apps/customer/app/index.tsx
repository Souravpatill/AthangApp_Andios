import { Redirect } from "expo-router";
import { LogOut, MapPin } from "lucide-react-native";
import { Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "../lib/auth-context";

export default function CustomerHomeScreen() {
  const {
    session,
    sessionInitialized,
    profile,
    profileLoading,
    profileError,
    isOnboarded,
    refreshProfile,
    signOut,
  } = useAuth();

  if (!sessionInitialized || (session && profileLoading && !profile)) {
    return (
      <SafeAreaView className="flex-1 bg-background px-5 pt-6">
        <View className="max-w-md w-full self-center">
          <View className="h-8 w-48 bg-muted rounded-md mb-3" />
          <View className="h-4 w-64 bg-muted rounded-md mb-6" />
          <View className="h-32 w-full bg-muted rounded-xl" />
        </View>
      </SafeAreaView>
    );
  }

  if (!session) {
    return <Redirect href="/login" />;
  }

  if (profileError && !profile) {
    return (
      <SafeAreaView className="flex-1 bg-background px-5 justify-center">
        <View className="max-w-md w-full self-center bg-card border border-border rounded-xl p-6">
          <Text className="font-serif text-xl text-foreground mb-2">
            Could not load your account
          </Text>
          <Text className="font-sans text-sm text-muted-foreground mb-5">
            {profileError}
          </Text>
          <View className="flex-row gap-3">
            <Pressable
              onPress={() => void refreshProfile()}
              className="flex-1 min-h-[44px] bg-primary rounded-md items-center justify-center"
            >
              <Text className="font-sans-semibold text-sm text-primary-foreground">
                Retry
              </Text>
            </Pressable>
            <Pressable
              onPress={() => void signOut()}
              className="flex-1 min-h-[44px] border border-border rounded-md items-center justify-center"
            >
              <Text className="font-sans-medium text-sm text-foreground">
                Sign Out
              </Text>
            </Pressable>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  if (!isOnboarded) {
    return <Redirect href="/onboarding" />;
  }

  const addr = profile?.defaultAddress;

  return (
    <SafeAreaView className="flex-1 bg-background px-5 pt-6">
      <View className="max-w-md w-full self-center">
        <View className="flex-row items-center justify-between mb-6">
          <View>
            <Text className="font-serif text-[26px] leading-[32px] text-foreground">
              Good morning, {profile?.user.name}
            </Text>
            <Text className="font-sans text-xs text-muted-foreground mt-0.5">
              Athang Dairy Farm • Daily A2 Delivery
            </Text>
          </View>
          <Pressable
            onPress={() => void signOut()}
            className="min-h-[44px] min-w-[44px] items-center justify-center border border-border rounded-md bg-card"
            accessibilityLabel="Sign out"
          >
            <LogOut size={18} color="#1B4332" strokeWidth={1.75} />
          </Pressable>
        </View>

        {addr ? (
          <View className="bg-card border border-border rounded-xl p-5">
            <View className="flex-row items-center mb-2">
              <MapPin size={16} color="#BC6C25" strokeWidth={1.75} />
              <Text className="font-sans-semibold text-xs uppercase tracking-wider text-accent ml-1.5">
                Delivery Address
              </Text>
            </View>
            <Text className="font-sans-semibold text-base text-foreground">
              {addr.flatNo}
              {addr.wing ? `, ${addr.wing}` : ""}, {addr.societyName}
            </Text>
            <Text className="font-sans text-sm text-muted-foreground mt-0.5">
              {addr.zoneName} — {addr.pincode}
            </Text>
            {addr.deliveryNote ? (
              <Text className="font-sans text-xs text-muted-strong mt-2">
                Note: {addr.deliveryNote}
              </Text>
            ) : null}
          </View>
        ) : null}
      </View>
    </SafeAreaView>
  );
}
