import type { Session } from "@supabase/supabase-js";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { ApiError, fetchMe, type MeResponse } from "./api";
import { supabase } from "./supabase";

interface AuthContextValue {
  session: Session | null;
  sessionInitialized: boolean;
  profile: MeResponse | null;
  profileLoading: boolean;
  profileError: string | null;
  isOnboarded: boolean;
  refreshProfile: () => Promise<MeResponse | null>;
  setProfileData: (data: MeResponse) => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [sessionInitialized, setSessionInitialized] = useState(false);
  const [profile, setProfile] = useState<MeResponse | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!mounted) return;
        setSession(data.session ?? null);
        setSessionInitialized(true);
      })
      .catch(() => {
        if (!mounted) return;
        setSession(null);
        setSessionInitialized(true);
      });

    // Keep onAuthStateChange synchronous to avoid Supabase v2 deadlocks.
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession ?? null);
      if (!nextSession) {
        setProfile(null);
        setProfileError(null);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const loadProfile = useCallback(async (): Promise<MeResponse | null> => {
    setProfileLoading(true);
    setProfileError(null);
    try {
      const me = await fetchMe();
      setProfile(me);
      return me;
    } catch (err) {
      const message =
        err instanceof ApiError
          ? err.message
          : "Could not load your account profile.";
      setProfileError(message);
      return null;
    } finally {
      setProfileLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!sessionInitialized) return;
    if (!session?.access_token) {
      setProfile(null);
      setProfileLoading(false);
      return;
    }
    void loadProfile();
  }, [sessionInitialized, session?.access_token, loadProfile]);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setSession(null);
    setProfile(null);
    setProfileError(null);
  }, []);

  const isOnboarded = Boolean(
    profile?.user.phone && profile?.defaultAddress?.id
  );

  return (
    <AuthContext.Provider
      value={{
        session,
        sessionInitialized,
        profile,
        profileLoading,
        profileError,
        isOnboarded,
        refreshProfile: loadProfile,
        setProfileData: setProfile,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}
