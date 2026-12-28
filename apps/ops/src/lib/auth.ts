import { NextResponse } from "next/server";
import type { User as SupabaseAuthUser } from "@supabase/supabase-js";
import { eq } from "drizzle-orm";
import { db, users } from "@athang/db";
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

  const emailPrefix = authUser.email?.split("@")[0]?.trim() || "Customer";
  return emailPrefix.slice(0, 120);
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

  if (!authUser.email) {
    throw new AuthError(401, "Authenticated account is missing an email");
  }

  // Auto-provision the users row on first login; ignore conflict to handle races/email collisions.
  await db
    .insert(users)
    .values({
      id: authUser.id,
      email: authUser.email,
      name: deriveDisplayName(authUser),
      role: "customer",
    })
    .onConflictDoNothing();

  const [dbUser] = await db
    .select()
    .from(users)
    .where(eq(users.id, authUser.id))
    .limit(1);

  if (!dbUser) {
    throw new AuthError(
      409,
      "Account email conflicts with an existing user record"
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
