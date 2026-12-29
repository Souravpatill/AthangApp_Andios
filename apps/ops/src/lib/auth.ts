import { NextResponse } from "next/server";
import type { User as SupabaseAuthUser } from "@supabase/supabase-js";
import { db, eq, users } from "@athang/db";
import {
  createBearerSupabaseClient,
  createCookieSupabaseClient,
} from "./supabase/server";

export type DbUser = typeof users.$inferSelect;

export interface AuthenticatedContext {
  authUser: SupabaseAuthUser;
  dbUser: DbUser;
}

export class AuthError extends Error {
  readonly status: 401 | 403 | 409;

  constructor(status: 401 | 403 | 409, message: string) {
    super(message);
    this.name = "AuthError";
    this.status = status;
  }
}

export function authErrorResponse(error: unknown): NextResponse | null {
  if (error instanceof AuthError) {
    return NextResponse.json(
      { error: error.message },
      { status: error.status }
    );
  }
  return null;
}

function extractBearerToken(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim() || null;
}

export function normalizeIndianPhone(
  rawPhone: string | null | undefined
): string | null {
  if (!rawPhone) return null;
  const cleaned = rawPhone.replace(/[\s()-]/g, "").trim();
  const match = /^(?:\+?91)?([6-9]\d{9})$/.exec(cleaned);
  return match?.[1] ?? null;
}

function deriveDisplayName(authUser: SupabaseAuthUser): string {
  const metaName =
    typeof authUser.user_metadata?.full_name === "string"
      ? authUser.user_metadata.full_name.trim()
      : typeof authUser.user_metadata?.name === "string"
        ? authUser.user_metadata.name.trim()
        : "";

  if (metaName.length >= 2) {
    return metaName.slice(0, 120);
  }

  const emailPrefix = authUser.email?.split("@")[0]?.trim();
  if (emailPrefix) {
    return emailPrefix.slice(0, 120);
  }

  return "Athang Customer";
}

/**
 * Verifies the caller via Bearer token (Expo app) or cookies (Owner PWA),
 * auto-provisions the `users` row on first login, and returns the active user.
 */
export async function requireAuth(
  request: Request
): Promise<AuthenticatedContext> {
  const bearerToken = extractBearerToken(request);

  let authUser: SupabaseAuthUser | null = null;
  if (bearerToken) {
    const supabase = createBearerSupabaseClient(bearerToken);
    const { data, error } = await supabase.auth.getUser(bearerToken);
    if (error || !data.user) {
      throw new AuthError(401, "Invalid or expired access token");
    }
    authUser = data.user;
  } else {
    const supabase = await createCookieSupabaseClient();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) {
      throw new AuthError(401, "Authentication required");
    }
    authUser = data.user;
  }

  const normalizedEmail = authUser.email?.trim() || null;
  const normalizedPhone = normalizeIndianPhone(authUser.phone);

  if (!normalizedEmail && !normalizedPhone) {
    throw new AuthError(
      401,
      "Authenticated account is missing an email or mobile number"
    );
  }

  // Auto-provision the users row on first login; ignore conflict to handle races/collisions.
  await db
    .insert(users)
    .values({
      id: authUser.id,
      email: normalizedEmail,
      ...(normalizedPhone ? { phone: normalizedPhone } : {}),
      name: deriveDisplayName(authUser),
      role: "customer",
    })
    .onConflictDoNothing();

  let [dbUser] = await db
    .select()
    .from(users)
    .where(eq(users.id, authUser.id))
    .limit(1);

  // If the account has both email and phone and only the phone collided,
  // still allow email-keyed auto-provisioning without failing the login.
  if (!dbUser && normalizedEmail && normalizedPhone) {
    await db
      .insert(users)
      .values({
        id: authUser.id,
        email: normalizedEmail,
        name: deriveDisplayName(authUser),
        role: "customer",
      })
      .onConflictDoNothing();

    [dbUser] = await db
      .select()
      .from(users)
      .where(eq(users.id, authUser.id))
      .limit(1);
  }

  if (!dbUser) {
    throw new AuthError(
      409,
      normalizedEmail === null
        ? "This mobile number is already linked to an existing account. Please sign in with your email or Google account."
        : "Account email or mobile number conflicts with an existing user record"
    );
  }

  if (!dbUser.isActive) {
    throw new AuthError(403, "Account is inactive");
  }

  return { authUser, dbUser };
}

/**
 * Strictly enforces `role === 'admin'` server-side.
 */
export async function requireAdmin(
  request: Request
): Promise<AuthenticatedContext> {
  const ctx = await requireAuth(request);
  if (ctx.dbUser.role !== "admin") {
    throw new AuthError(403, "Forbidden: admin access required");
  }
  return ctx;
}
