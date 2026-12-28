"use client";

import { useEffect, useState } from "react";
import { AlertCircle, ArrowRight, Loader2, LogOut, Mail, ShieldCheck } from "lucide-react";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

const RESEND_COOLDOWN_SECONDS = 30;

export default function OpsLoginPage() {
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [step, setStep] = useState<"email" | "otp" | "non_admin">("email");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const err = params.get("error");
    const msg = params.get("message");
    if (msg) {
      setErrorMsg(msg);
    } else if (err === "auth_callback_failed") {
      setErrorMsg("Sign-in link expired or opened in a different browser. Please request a new link.");
    }
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  async function handleSendOtp(e?: React.FormEvent) {
    e?.preventDefault();
    if (submitting) return;

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg("Enter a valid owner email address.");
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);

    try {
      const supabase = createBrowserSupabaseClient();
      const { error } = await supabase.auth.signInWithOtp({
        email: cleanEmail,
        options: {
          shouldCreateUser: true,
          emailRedirectTo: `${window.location.origin}/auth/callback`,
        },
      });

      if (error) {
        setErrorMsg(error.message);
        return;
      }

      setEmail(cleanEmail);
      setStep("otp");
      setCooldown(RESEND_COOLDOWN_SECONDS);
    } catch {
      setErrorMsg("Unable to send verification code. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVerifyOtp(e?: React.FormEvent) {
    e?.preventDefault();
    if (submitting) return;

    const cleanOtp = otp.trim();
    if (!/^\d{6}$/.test(cleanOtp)) {
      setErrorMsg("Enter the 6-digit verification code.");
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);

    try {
      const supabase = createBrowserSupabaseClient();
      const { data, error } = await supabase.auth.verifyOtp({
        email,
        token: cleanOtp,
        type: "email",
      });

      if (error || !data.session) {
        setErrorMsg(error?.message ?? "Invalid or expired verification code.");
        return;
      }

      const meRes = await fetch("/api/me", { method: "GET" });
      if (!meRes.ok) {
        setErrorMsg("Could not verify account role. Please try again.");
        return;
      }

      const meData = (await meRes.json()) as {
        user?: { role?: string };
      };

      if (meData.user?.role !== "admin") {
        setStep("non_admin");
        return;
      }

      window.location.assign("/");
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
      const supabase = createBrowserSupabaseClient();
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: {
          shouldCreateUser: true,
          emailRedirectTo: `${window.location.origin}/auth/callback`,
        },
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

  async function handleSignOut() {
    const supabase = createBrowserSupabaseClient();
    await supabase.auth.signOut();
    setOtp("");
    setErrorMsg(null);
    setStep("email");
  }

  async function handleGoogleSignIn() {
    if (submitting) return;
    setSubmitting(true);
    setErrorMsg(null);

    try {
      const supabase = createBrowserSupabaseClient();
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
        },
      });
      if (error) {
        setErrorMsg(error.message);
        setSubmitting(false);
      }
    } catch {
      setErrorMsg("Unable to start Google sign-in. Please try again.");
      setSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen bg-background flex items-center justify-center px-5 py-8">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <div className="font-script text-5xl text-primary leading-none">
            Athang
          </div>
          <div className="font-serif text-xs tracking-[3px] text-accent uppercase mt-1">
            DAIRY FARM • OPS
          </div>
        </div>

        <div className="bg-card border border-border rounded-xl p-6 shadow-card">
          {step === "non_admin" ? (
            <div>
              <div className="flex items-start gap-2.5 bg-missed-surface border border-missed/20 rounded-md p-3.5 mb-5">
                <AlertCircle className="w-5 h-5 text-missed shrink-0 mt-0.5" strokeWidth={1.75} />
                <div>
                  <p className="text-sm font-semibold text-missed">
                    Owner/Admin access required
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Signed in as {email}. This portal is restricted to Athang Dairy Farm operations.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="w-full min-h-[48px] rounded-md border border-border bg-background text-foreground font-semibold text-sm flex items-center justify-center gap-2 hover:border-primary"
              >
                <LogOut className="w-4 h-4" strokeWidth={1.75} />
                Sign Out
              </button>
            </div>
          ) : (
            <>
              <h1 className="font-serif text-2xl text-foreground mb-1.5">
                {step === "email" ? "Owner & Delivery Sign In" : "Check Your Email"}
              </h1>
              <p className="text-sm text-muted-foreground mb-5">
                {step === "email"
                  ? "Sign in to access the 6:00 AM morning delivery route."
                  : `Click the Sign in link sent to ${email} on this device (or enter a 6-digit code if shown).`}
              </p>

              {errorMsg ? (
                <div className="flex items-center gap-2.5 bg-missed-surface border border-missed/20 rounded-md px-3.5 py-3 mb-4">
                  <AlertCircle className="w-4 h-4 text-missed shrink-0" strokeWidth={1.75} />
                  <p className="text-xs font-medium text-missed">{errorMsg}</p>
                </div>
              ) : null}

              {step === "email" ? (
                <form onSubmit={(e) => void handleSendOtp(e)}>
                  <label className="block text-xs font-medium text-foreground mb-1.5">
                    Owner Email
                  </label>
                  <div className="flex items-center bg-background border border-border rounded-md px-3.5 min-h-[48px] mb-5 focus-within:border-primary">
                    <Mail className="w-4 h-4 text-muted-foreground shrink-0" strokeWidth={1.75} />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        if (errorMsg) setErrorMsg(null);
                      }}
                      placeholder="owner@athangdairy.in"
                      className="flex-1 bg-transparent text-sm text-foreground ml-2.5 py-2.5 outline-none"
                      autoComplete="email"
                      disabled={submitting}
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full min-h-[48px] rounded-md bg-primary text-primary-foreground font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    {submitting ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <>
                        Send 6-Digit Code
                        <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
                      </>
                    )}
                  </button>

                  <div className="flex items-center gap-3 my-4">
                    <div className="h-[1px] flex-1 bg-border" />
                    <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                      or
                    </span>
                    <div className="h-[1px] flex-1 bg-border" />
                  </div>

                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleGoogleSignIn()}
                    className="w-full min-h-[48px] rounded-md border border-border bg-background text-foreground font-semibold text-sm flex items-center justify-center gap-2 hover:border-primary disabled:opacity-60"
                  >
                    Continue with Google
                  </button>
                </form>
              ) : (
                <form onSubmit={(e) => void handleVerifyOtp(e)}>
                  <label className="block text-xs font-medium text-foreground mb-1.5">
                    Verification Code
                  </label>
                  <div className="flex items-center bg-background border border-border rounded-md px-3.5 min-h-[48px] mb-5 focus-within:border-primary">
                    <ShieldCheck className="w-4 h-4 text-muted-foreground shrink-0" strokeWidth={1.75} />
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={otp}
                      onChange={(e) => {
                        setOtp(e.target.value.replace(/[^0-9]/g, "").slice(0, 6));
                        if (errorMsg) setErrorMsg(null);
                      }}
                      placeholder="123456"
                      className="flex-1 bg-transparent text-base font-semibold tracking-[4px] text-foreground ml-2.5 py-2.5 outline-none"
                      autoComplete="one-time-code"
                      disabled={submitting}
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full min-h-[48px] rounded-md bg-primary text-primary-foreground font-semibold text-sm flex items-center justify-center gap-2 mb-4 disabled:opacity-60"
                  >
                    {submitting ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      "Verify & Open Route"
                    )}
                  </button>

                  <div className="flex items-center justify-between">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => {
                        setStep("email");
                        setOtp("");
                        setErrorMsg(null);
                      }}
                      className="min-h-[44px] text-xs font-medium text-muted-foreground hover:text-foreground"
                    >
                      Change email
                    </button>

                    <button
                      type="button"
                      disabled={submitting || cooldown > 0}
                      onClick={() => void handleResendOtp()}
                      className={`min-h-[44px] text-xs font-semibold ${
                        cooldown > 0 ? "text-muted-foreground" : "text-accent"
                      }`}
                    >
                      {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
                    </button>
                  </div>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    </main>
  );
}
