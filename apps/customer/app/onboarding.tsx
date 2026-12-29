import { indianPhoneSchema, pincodeSchema, updateMeSchema } from "@athang/shared";
import { Redirect, router } from "expo-router";
import {
  AlertCircle,
  CheckCircle2,
  MapPin,
  Phone,
  User,
} from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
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
import {
  ApiError,
  checkServiceability,
  updateMe,
  type ServiceabilityZone,
} from "../lib/api";
import { useAuth } from "../lib/auth-context";

type ServiceabilityStatus =
  | { state: "idle" }
  | { state: "checking" }
  | { state: "serviceable"; zones: ServiceabilityZone[] }
  | { state: "unserviceable"; message: string };

function extractVerifiedIndianPhone(
  authUser:
    | {
        phone?: string | null;
        phone_confirmed_at?: string | null;
        app_metadata?: Record<string, unknown>;
      }
    | null
    | undefined
): string | null {
  if (!authUser?.phone) return null;
  const isVerified =
    Boolean(authUser.phone_confirmed_at) ||
    authUser.app_metadata?.provider === "phone" ||
    (Array.isArray(authUser.app_metadata?.providers) &&
      authUser.app_metadata.providers.includes("phone"));
  if (!isVerified) return null;

  const cleaned = authUser.phone.replace(/[\s()-]/g, "").trim();
  const match = /^(?:\+?91)?([6-9]\d{9})$/.exec(cleaned);
  return match?.[1] ?? null;
}

export default function OnboardingScreen() {
  const {
    session,
    sessionInitialized,
    profile,
    profileLoading,
    isOnboarded,
    setProfileData,
    signOut,
  } = useAuth();

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [pincode, setPincode] = useState("");
  const [societyName, setSocietyName] = useState("");
  const [wing, setWing] = useState("");
  const [flatNo, setFlatNo] = useState("");
  const [deliveryNote, setDeliveryNote] = useState("");

  const [serviceability, setServiceability] = useState<ServiceabilityStatus>({
    state: "idle",
  });
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const prefilledRef = useRef(false);
  const pincodeReqIdRef = useRef(0);

  const verifiedAuthPhone = extractVerifiedIndianPhone(session?.user);
  const isPhoneLocked = Boolean(verifiedAuthPhone);

  useEffect(() => {
    if (verifiedAuthPhone) {
      setPhone(verifiedAuthPhone);
    }
  }, [verifiedAuthPhone]);

  useEffect(() => {
    if (!profile || prefilledRef.current) return;
    prefilledRef.current = true;
    if (profile.user.name && profile.user.name !== "Athang Customer") {
      setName(profile.user.name);
    }
    if (!verifiedAuthPhone && profile.user.phone) {
      setPhone(profile.user.phone);
    }
    if (profile.defaultAddress) {
      setPincode(profile.defaultAddress.pincode);
      setSocietyName(profile.defaultAddress.societyName);
      setWing(profile.defaultAddress.wing ?? "");
      setFlatNo(profile.defaultAddress.flatNo);
      setDeliveryNote(profile.defaultAddress.deliveryNote ?? "");
    }
  }, [profile, verifiedAuthPhone]);

  useEffect(() => {
    const cleanPincode = pincode.trim();

    if (cleanPincode.length < 6) {
      pincodeReqIdRef.current += 1;
      setServiceability({ state: "idle" });
      return;
    }

    const parsed = pincodeSchema.safeParse(cleanPincode);
    if (!parsed.success) {
      pincodeReqIdRef.current += 1;
      setServiceability({
        state: "unserviceable",
        message: parsed.error.issues[0]?.message ?? "Enter a valid 6-digit pincode.",
      });
      return;
    }

    const reqId = ++pincodeReqIdRef.current;
    setServiceability({ state: "checking" });

    checkServiceability(parsed.data)
      .then((res) => {
        if (pincodeReqIdRef.current !== reqId) return;
        if (res.serviceable && res.zones.length > 0) {
          setServiceability({ state: "serviceable", zones: res.zones });
        } else {
          setServiceability({
            state: "unserviceable",
            message: `We do not deliver to ${parsed.data} yet.`,
          });
        }
      })
      .catch(() => {
        if (pincodeReqIdRef.current !== reqId) return;
        setServiceability({
          state: "unserviceable",
          message: "Could not verify pincode. Please try again.",
        });
      });
  }, [pincode]);

  if (sessionInitialized && !session) {
    return <Redirect href="/login" />;
  }

  if (sessionInitialized && isOnboarded) {
    return <Redirect href="/" />;
  }

  const isServiceable = serviceability.state === "serviceable";
  const canSubmit = !submitting && !profileLoading && isServiceable;

  async function handleSubmit() {
    if (!canSubmit) return;

    const cleanName = name.trim();
    const cleanPhone = (verifiedAuthPhone ?? phone).trim();
    const cleanPincode = pincode.trim();
    const cleanSociety = societyName.trim();
    const cleanWing = wing.trim();
    const cleanFlat = flatNo.trim();
    const cleanNote = deliveryNote.trim();

    if (cleanName.length < 2) {
      setErrorMsg("Please enter your full name.");
      return;
    }

    const phoneResult = indianPhoneSchema.safeParse(cleanPhone);
    if (!phoneResult.success) {
      setErrorMsg(
        phoneResult.error.issues[0]?.message ??
          "Enter a valid 10-digit Indian mobile number."
      );
      return;
    }

    const shouldSendPhone =
      !isPhoneLocked || profile?.user.phone !== phoneResult.data;

    const payload = {
      name: cleanName,
      ...(shouldSendPhone ? { phone: phoneResult.data } : {}),
      address: {
        pincode: cleanPincode,
        societyName: cleanSociety,
        wing: cleanWing || undefined,
        flatNo: cleanFlat,
        deliveryNote: cleanNote || undefined,
      },
    };

    const parsed = updateMeSchema.safeParse(payload);
    if (!parsed.success) {
      const firstError = Object.values(parsed.error.flatten().fieldErrors)
        .flat()
        .find(Boolean);
      setErrorMsg(firstError ?? "Please check your delivery details.");
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);

    try {
      const updated = await updateMe(parsed.data);
      setProfileData(updated);
      router.replace("/");
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : "Could not save your delivery details. Please try again.";
      setErrorMsg(msg);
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
          contentContainerStyle={{ paddingBottom: 24 }}
          keyboardShouldPersistTaps="handled"
          className="flex-1 px-5"
        >
          <View className="max-w-md w-full self-center pt-4">
            {/* Header */}
            <View className="flex-row items-center justify-between mb-6">
              <View className="flex-1 pr-3">
                <Text className="font-serif text-[26px] leading-[32px] text-foreground">
                  Where should we deliver?
                </Text>
                <Text className="font-sans text-sm text-muted-foreground mt-1">
                  Morning doorstep delivery between 5:30 AM and 7:30 AM across Thane.
                </Text>
              </View>
              <Pressable
                onPress={signOut}
                className="min-h-[44px] justify-center px-2"
              >
                <Text className="font-sans-medium text-xs text-muted-foreground">
                  Sign out
                </Text>
              </Pressable>
            </View>

            {errorMsg ? (
              <View className="flex-row items-center bg-missed-surface border border-missed/20 rounded-md px-3.5 py-3 mb-4">
                <AlertCircle size={18} color="#9B2226" strokeWidth={1.75} />
                <Text className="font-sans-medium text-xs text-missed ml-2.5 flex-1">
                  {errorMsg}
                </Text>
              </View>
            ) : null}

            {/* Contact Card */}
            <View className="bg-card border border-border rounded-xl p-5 mb-4">
              <Text className="font-sans-semibold text-xs uppercase tracking-wider text-muted-foreground mb-4">
                Contact Details
              </Text>

              <Text className="font-sans-medium text-xs text-foreground mb-1.5">
                Full Name
              </Text>
              <View className="flex-row items-center bg-background border border-border rounded-md px-3.5 min-h-[48px] mb-4">
                <User size={18} color="#64748B" strokeWidth={1.75} />
                <TextInput
                  className="flex-1 font-sans text-base text-foreground ml-2.5 py-2.5"
                  placeholder="Priya Deshmukh"
                  placeholderTextColor="#94A3B8"
                  value={name}
                  onChangeText={(t) => {
                    setName(t);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  autoCapitalize="words"
                  editable={!submitting}
                />
              </View>

              <View className="flex-row items-center justify-between mb-1.5">
                <Text className="font-sans-medium text-xs text-foreground">
                  WhatsApp / Mobile Number
                </Text>
                {isPhoneLocked ? (
                  <View className="flex-row items-center bg-delivered-surface rounded-full px-2.5 py-0.5">
                    <CheckCircle2 size={12} color="#2D6A4F" strokeWidth={1.75} />
                    <Text className="font-sans-semibold text-[11px] text-delivered ml-1">
                      Verified
                    </Text>
                  </View>
                ) : null}
              </View>
              <View
                className={`flex-row items-center border border-border rounded-md px-3.5 min-h-[48px] ${
                  isPhoneLocked ? "bg-muted/60" : "bg-background"
                }`}
              >
                <Phone size={18} color="#64748B" strokeWidth={1.75} />
                <Text className="font-sans-medium text-base text-muted-foreground ml-2.5">
                  +91
                </Text>
                <TextInput
                  className={`flex-1 font-sans text-base ml-2 py-2.5 ${
                    isPhoneLocked ? "text-muted-foreground" : "text-foreground"
                  }`}
                  placeholder="9876543210"
                  placeholderTextColor="#94A3B8"
                  value={phone}
                  onChangeText={(t) => {
                    setPhone(t.replace(/[^0-9]/g, "").slice(0, 10));
                    if (errorMsg) setErrorMsg(null);
                  }}
                  keyboardType="phone-pad"
                  maxLength={10}
                  editable={!submitting && !isPhoneLocked}
                />
              </View>
            </View>

            {/* Address Card */}
            <View className="bg-card border border-border rounded-xl p-5">
              <Text className="font-sans-semibold text-xs uppercase tracking-wider text-muted-foreground mb-4">
                Thane Delivery Address
              </Text>

              <Text className="font-sans-medium text-xs text-foreground mb-1.5">
                Pincode
              </Text>
              <View className="flex-row items-center bg-background border border-border rounded-md px-3.5 min-h-[48px]">
                <MapPin size={18} color="#64748B" strokeWidth={1.75} />
                <TextInput
                  className="flex-1 font-sans-medium text-base text-foreground ml-2.5 py-2.5"
                  placeholder="400607"
                  placeholderTextColor="#94A3B8"
                  value={pincode}
                  onChangeText={(t) => {
                    setPincode(t.replace(/[^0-9]/g, "").slice(0, 6));
                    if (errorMsg) setErrorMsg(null);
                  }}
                  keyboardType="number-pad"
                  maxLength={6}
                  editable={!submitting}
                />
                {serviceability.state === "checking" ? (
                  <ActivityIndicator size="small" color="#1B4332" />
                ) : null}
              </View>

              {/* Serviceability Pill */}
              {serviceability.state === "serviceable" ? (
                <View className="flex-row items-center self-start bg-delivered-surface rounded-full px-3 py-1.5 mt-2.5">
                  <CheckCircle2 size={15} color="#2D6A4F" strokeWidth={1.75} />
                  <Text className="font-sans-medium text-xs text-delivered ml-1.5">
                    Deliverable in {serviceability.zones.map((z) => z.name).join(", ")}
                  </Text>
                </View>
              ) : null}

              {serviceability.state === "unserviceable" ? (
                <View className="flex-row items-center self-start bg-missed-surface rounded-full px-3 py-1.5 mt-2.5">
                  <AlertCircle size={15} color="#9B2226" strokeWidth={1.75} />
                  <Text className="font-sans-medium text-xs text-missed ml-1.5">
                    {serviceability.message}
                  </Text>
                </View>
              ) : null}

              <Text className="font-sans-medium text-xs text-foreground mt-4 mb-1.5">
                Society / Building Name
              </Text>
              <TextInput
                className="bg-background border border-border rounded-md px-3.5 min-h-[48px] font-sans text-base text-foreground mb-4"
                placeholder="Hiranandani Estate / Regency Towers"
                placeholderTextColor="#94A3B8"
                value={societyName}
                onChangeText={(t) => {
                  setSocietyName(t);
                  if (errorMsg) setErrorMsg(null);
                }}
                editable={!submitting}
              />

              <View className="flex-row gap-3 mb-4">
                <View className="flex-1">
                  <Text className="font-sans-medium text-xs text-foreground mb-1.5">
                    Wing (Optional)
                  </Text>
                  <TextInput
                    className="bg-background border border-border rounded-md px-3.5 min-h-[48px] font-sans text-base text-foreground"
                    placeholder="B-Wing"
                    placeholderTextColor="#94A3B8"
                    value={wing}
                    onChangeText={setWing}
                    editable={!submitting}
                  />
                </View>

                <View className="flex-1">
                  <Text className="font-sans-medium text-xs text-foreground mb-1.5">
                    Flat / House No.
                  </Text>
                  <TextInput
                    className="bg-background border border-border rounded-md px-3.5 min-h-[48px] font-sans text-base text-foreground"
                    placeholder="402"
                    placeholderTextColor="#94A3B8"
                    value={flatNo}
                    onChangeText={(t) => {
                      setFlatNo(t);
                      if (errorMsg) setErrorMsg(null);
                    }}
                    editable={!submitting}
                  />
                </View>
              </View>

              <Text className="font-sans-medium text-xs text-foreground mb-1.5">
                Morning Delivery Note (Optional)
              </Text>
              <TextInput
                className="bg-background border border-border rounded-md px-3.5 py-3 min-h-[72px] font-sans text-sm text-foreground"
                placeholder="Leave in milk bag outside door / Do not ring bell at 6 AM"
                placeholderTextColor="#94A3B8"
                value={deliveryNote}
                onChangeText={setDeliveryNote}
                multiline
                textAlignVertical="top"
                editable={!submitting}
              />
            </View>
          </View>
        </ScrollView>

        {/* Sticky Bottom CTA */}
        <View className="bg-background border-t border-border px-5 py-3.5">
          <View className="max-w-md w-full self-center">
            <Pressable
              onPress={handleSubmit}
              disabled={!canSubmit}
              className={`min-h-[48px] rounded-md flex-row items-center justify-center px-5 ${
                canSubmit ? "bg-primary" : "bg-primary/40"
              }`}
            >
              {submitting ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <Text className="font-sans-semibold text-base text-primary-foreground">
                  Save & Continue
                </Text>
              )}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
