import * as Linking from "expo-linking";
import { Redirect, router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { AlertCircle, ArrowRight, Mail, ShieldCheck } from "lucide-react-native";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "../lib/auth-context";
import { isSupabaseConfigured, supabase } from "../lib/supabase";

WebBrowser.maybeCompleteAuthSession();

const RESEND_COOLDOWN_SECONDS = 30;

export default function LoginScreen() {
  const { session, sessionInitialized, isOnboarded, refreshProfile } = useAuth();

  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [step, setStep] = useState<"email" | "otp">("email");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  if (sessionInitialized && session) {
    return <Redirect href={isOnboarded ? "/" : "/onboarding"} />;
  }

  async function handleSendOtp() {
    if (submitting) return;
    const trimmedEmail = email.trim().toLowerCase();

    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setErrorMsg("Please enter a valid email address.");
      return;
    }

    if (!isSupabaseConfigured) {
      setErrorMsg(
        "Supabase is not configured. Check EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY."
      );
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);

    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: trimmedEmail,
        options: { shouldCreateUser: true },
      });

      if (error) {
        setErrorMsg(error.message);
        return;
      }

      setEmail(trimmedEmail);
      setStep("otp");
      setCooldown(RESEND_COOLDOWN_SECONDS);
    } catch {
      setErrorMsg("Unable to send verification code. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVerifyOtp() {
    if (submitting) return;
    const cleanOtp = otp.trim();

    if (!/^\d{6}$/.test(cleanOtp)) {
      setErrorMsg("Enter the 6-digit code sent to your email.");
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);

    try {
      const { data, error } = await supabase.auth.verifyOtp({
        email,
        token: cleanOtp,
        type: "email",
      });

      if (error || !data.session) {
        setErrorMsg(error?.message ?? "Invalid or expired verification code.");
        return;
      }

      const me = await refreshProfile();
      if (me?.user.phone && me?.defaultAddress?.id) {
        router.replace("/");
      } else {
        router.replace("/onboarding");
      }
    } catch {
      setErrorMsg("Verification failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResendOtp() {
    if (submitting || cooldown > 0) return;
    setSubmitting(true);
    setErrorMsg(null);

    try {
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: true },
      });

      if (error) {
        setErrorMsg(error.message);
        return;
      }

      setCooldown(RESEND_COOLDOWN_SECONDS);
    } catch {
      setErrorMsg("Could not resend code. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogleSignIn() {
    if (submitting) return;
    if (!isSupabaseConfigured) {
      setErrorMsg(
        "Supabase is not configured. Check EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY."
      );
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);

    try {
      if (Platform.OS === "web") {
        const redirectTo =
          typeof window !== "undefined" ? window.location.origin : undefined;
        const { error } = await supabase.auth.signInWithOAuth({
          provider: "google",
          options: { redirectTo },
        });
        if (error) {
          setErrorMsg(error.message);
          setSubmitting(false);
        }
        return;
      }

      const redirectUrl = Linking.createURL("login");
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: redirectUrl,
          skipBrowserRedirect: true,
        },
      });

      if (error || !data?.url) {
        setErrorMsg(error?.message ?? "Unable to start Google sign-in.");
        setSubmitting(false);
        return;
      }

      const authResult = await WebBrowser.openAuthSessionAsync(
        data.url,
        redirectUrl
      );

      if (authResult.type !== "success" || !authResult.url) {
        setSubmitting(false);
        return;
      }

      const parsedUrl = new URL(authResult.url);
      const code = parsedUrl.searchParams.get("code");

      if (code) {
        const { error: exchangeErr } =
          await supabase.auth.exchangeCodeForSession(code);
        if (exchangeErr) {
          setErrorMsg(exchangeErr.message);
          setSubmitting(false);
          return;
        }
      } else {
        const hashPart = authResult.url.split("#")[1] ?? "";
        const hashParams = new URLSearchParams(hashPart);
        const accessToken = hashParams.get("access_token");
        const refreshToken = hashParams.get("refresh_token");

        if (!accessToken || !refreshToken) {
          setErrorMsg("Google sign-in did not return a valid session.");
          setSubmitting(false);
          return;
        }

        const { error: sessionErr } = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });
        if (sessionErr) {
          setErrorMsg(sessionErr.message);
          setSubmitting(false);
          return;
        }
      }

      const me = await refreshProfile();
      if (me?.user.phone && me?.defaultAddress?.id) {
        router.replace("/");
      } else {
        router.replace("/onboarding");
      }
    } catch {
      setErrorMsg("Google sign-in failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <SafeAreaView className="flex-1 bg-background">
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView
          contentContainerStyle={{ flexGrow: 1 }}
          keyboardShouldPersistTaps="handled"
          className="px-5"
        >
          <View className="flex-1 justify-center py-8 max-w-md w-full self-center">
            {/* Brand Lockup */}
            <View className="items-center mb-8">
              <Text className="font-script text-5xl text-primary leading-tight">
                Athang
              </Text>
              <Text className="font-serif text-xs tracking-[3px] text-accent uppercase mt-1">
                DAIRY FARM
              </Text>
            </View>

            {/* Login Card */}
            <View className="bg-card border border-border rounded-xl p-6">
              <Text className="font-serif text-[24px] leading-[30px] text-foreground mb-2">
                {step === "email"
                  ? "Pure A2 milk at your doorstep"
                  : "Enter verification code"}
              </Text>
              <Text className="font-sans text-sm text-muted-foreground mb-6">
                {step === "email"
                  ? "Sign in with your email to manage your morning milk deliveries across Thane."
                  : `We sent a 6-digit code to ${email}`}
              </Text>

              {errorMsg ? (
                <View className="flex-row items-center bg-missed-surface border border-missed/20 rounded-md px-3.5 py-3 mb-4">
                  <AlertCircle size={18} color="#9B2226" strokeWidth={1.75} />
                  <Text className="font-sans-medium text-xs text-missed ml-2.5 flex-1">
                    {errorMsg}
                  </Text>
                </View>
              ) : null}

              {step === "email" ? (
                <View>
                  <Text className="font-sans-medium text-xs text-foreground mb-1.5">
                    Email Address
                  </Text>
                  <View className="flex-row items-center bg-background border border-border rounded-md px-3.5 min-h-[48px] mb-5">
                    <Mail size={18} color="#64748B" strokeWidth={1.75} />
                    <TextInput
                      className="flex-1 font-sans text-base text-foreground ml-2.5 py-2.5"
                      placeholder="you@example.com"
                      placeholderTextColor="#94A3B8"
                      value={email}
                      onChangeText={(text) => {
                        setEmail(text);
                        if (errorMsg) setErrorMsg(null);
                      }}
                      autoCapitalize="none"
                      autoCorrect={false}
                      keyboardType="email-address"
                      textContentType="emailAddress"
                      returnKeyType="done"
                      onSubmitEditing={handleSendOtp}
                      editable={!submitting}
                    />
                  </View>

                  <Pressable
                    onPress={handleSendOtp}
                    disabled={submitting}
                    className={`min-h-[48px] rounded-md flex-row items-center justify-center px-5 ${
                      submitting ? "bg-primary/70" : "bg-primary"
                    }`}
                  >
                    {submitting ? (
                      <ActivityIndicator color="#FFFFFF" size="small" />
                    ) : (
                      <>
                        <Text className="font-sans-semibold text-base text-primary-foreground mr-2">
                          Send 6-Digit Code
                        </Text>
                        <ArrowRight size={18} color="#FFFFFF" strokeWidth={1.75} />
                      </>
                    )}
                  </Pressable>

                  <View className="flex-row items-center my-4">
                    <View className="h-[1px] flex-1 bg-border" />
                    <Text className="font-sans-medium text-[11px] uppercase tracking-wider text-muted-foreground mx-3">
                      or
                    </Text>
                    <View className="h-[1px] flex-1 bg-border" />
                  </View>

                  <Pressable
                    onPress={() => void handleGoogleSignIn()}
                    disabled={submitting}
                    className="min-h-[48px] rounded-md border border-border bg-background flex-row items-center justify-center px-5"
                  >
                    <Text className="font-sans-semibold text-sm text-foreground">
                      Continue with Google
                    </Text>
                  </Pressable>
                </View>
              ) : (
                <View>
                  <Text className="font-sans-medium text-xs text-foreground mb-1.5">
                    6-Digit OTP Code
                  </Text>
                  <View className="flex-row items-center bg-background border border-border rounded-md px-3.5 min-h-[48px] mb-5">
                    <ShieldCheck size={18} color="#64748B" strokeWidth={1.75} />
                    <TextInput
                      className="flex-1 font-sans-semibold text-lg tracking-[4px] text-foreground ml-2.5 py-2.5"
                      placeholder="123456"
                      placeholderTextColor="#94A3B8"
                      value={otp}
                      onChangeText={(text) => {
                        setOtp(text.replace(/[^0-9]/g, "").slice(0, 6));
                        if (errorMsg) setErrorMsg(null);
                      }}
                      keyboardType="number-pad"
                      maxLength={6}
                      textContentType="oneTimeCode"
                      returnKeyType="done"
                      onSubmitEditing={handleVerifyOtp}
                      editable={!submitting}
                    />
                  </View>

                  <Pressable
                    onPress={handleVerifyOtp}
                    disabled={submitting}
                    className={`min-h-[48px] rounded-md flex-row items-center justify-center px-5 mb-4 ${
                      submitting ? "bg-primary/70" : "bg-primary"
                    }`}
                  >
                    {submitting ? (
                      <ActivityIndicator color="#FFFFFF" size="small" />
                    ) : (
                      <Text className="font-sans-semibold text-base text-primary-foreground">
                        Verify & Continue
                      </Text>
                    )}
                  </Pressable>

                  <View className="flex-row items-center justify-between pt-1">
                    <Pressable
                      onPress={() => {
                        setStep("email");
                        setOtp("");
                        setErrorMsg(null);
                      }}
                      disabled={submitting}
                      className="min-h-[44px] justify-center"
                    >
                      <Text className="font-sans-medium text-xs text-muted-foreground">
                        Change email
                      </Text>
                    </Pressable>

                    <Pressable
                      onPress={handleResendOtp}
                      disabled={submitting || cooldown > 0}
                      className="min-h-[44px] justify-center"
                    >
                      <Text
                        className={`font-sans-semibold text-xs ${
                          cooldown > 0 ? "text-muted-foreground" : "text-accent"
                        }`}
                      >
                        {cooldown > 0
                          ? `Resend in ${cooldown}s`
                          : "Resend code"}
                      </Text>
                    </Pressable>
                  </View>
                </View>
              )}
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
