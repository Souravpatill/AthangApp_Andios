import { Redirect, Tabs } from "expo-router";
import { CalendarDays, Home, ShoppingBag, User } from "lucide-react-native";
import { Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "../../lib/auth-context";

export default function CustomerTabsLayout() {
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
          <View className="h-40 w-full bg-muted rounded-xl mb-4" />
          <View className="h-24 w-full bg-muted rounded-xl" />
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

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: "#1B4332",
        tabBarInactiveTintColor: "#64748B",
        tabBarStyle: {
          backgroundColor: "#FFFFFF",
          borderTopColor: "#E2E8F0",
          borderTopWidth: 1,
          height: 64,
          paddingBottom: 8,
          paddingTop: 6,
        },
        tabBarLabelStyle: {
          fontFamily: "Inter_500Medium",
          fontSize: 11,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Home",
          tabBarIcon: ({ color, size }) => (
            <Home size={size ?? 20} color={color} strokeWidth={1.75} />
          ),
        }}
      />
      <Tabs.Screen
        name="plan"
        options={{
          title: "Plan",
          tabBarIcon: ({ color, size }) => (
            <CalendarDays size={size ?? 20} color={color} strokeWidth={1.75} />
          ),
        }}
      />
      <Tabs.Screen
        name="shop"
        options={{
          title: "Shop",
          tabBarIcon: ({ color, size }) => (
            <ShoppingBag size={size ?? 20} color={color} strokeWidth={1.75} />
          ),
        }}
      />
      <Tabs.Screen
        name="account"
        options={{
          title: "Account",
          tabBarIcon: ({ color, size }) => (
            <User size={size ?? 20} color={color} strokeWidth={1.75} />
          ),
        }}
      />
    </Tabs>
  );
}
