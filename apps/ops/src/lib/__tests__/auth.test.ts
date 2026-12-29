import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  AuthError,
  normalizeIndianPhone,
  requireAdmin,
  requireAuth,
} from "@/lib/auth";

const {
  mockGetUserBearer,
  mockGetUserCookie,
  mockInsertValues,
  mockOnConflictDoNothing,
  mockSelectLimit,
} = vi.hoisted(() => ({
  mockGetUserBearer: vi.fn(),
  mockGetUserCookie: vi.fn(),
  mockInsertValues: vi.fn(),
  mockOnConflictDoNothing: vi.fn(),
  mockSelectLimit: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createBearerSupabaseClient: vi.fn(() => ({
    auth: { getUser: mockGetUserBearer },
  })),
  createCookieSupabaseClient: vi.fn(async () => ({
    auth: { getUser: mockGetUserCookie },
  })),
}));

vi.mock("@athang/db", () => ({
  eq: vi.fn(),
  users: { id: "users.id" },
  db: {
    insert: vi.fn(() => ({
      values: mockInsertValues.mockReturnValue({
        onConflictDoNothing: mockOnConflictDoNothing.mockResolvedValue(undefined),
      }),
    })),
    select: vi.fn(() => ({
      from: vi.fn(() => ({
        where: vi.fn(() => ({
          limit: mockSelectLimit,
        })),
      })),
    })),
  },
}));

function makeAuthUser(overrides: Record<string, unknown> = {}) {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    email: "customer@athang.in",
    user_metadata: { full_name: "Aarav Kulkarni" },
    ...overrides,
  };
}

function makeDbUser(overrides: Record<string, unknown> = {}) {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    email: "customer@athang.in",
    phone: null,
    name: "Aarav Kulkarni",
    role: "customer",
    walletBalance: "0.00",
    isActive: true,
    createdAt: new Date("2026-12-28T00:00:00Z"),
    ...overrides,
  };
}

describe("requireAuth & requireAdmin", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("authenticates via Bearer token and auto-provisions the user row", async () => {
    const authUser = makeAuthUser();
    const dbUser = makeDbUser();

    mockGetUserBearer.mockResolvedValue({
      data: { user: authUser },
      error: null,
    });
    mockSelectLimit.mockResolvedValue([dbUser]);

    const req = new Request("http://localhost:3000/api/me", {
      headers: { Authorization: "Bearer valid-jwt-token" },
    });

    const ctx = await requireAuth(req);

    expect(mockGetUserBearer).toHaveBeenCalledWith("valid-jwt-token");
    expect(mockGetUserCookie).not.toHaveBeenCalled();
    expect(mockInsertValues).toHaveBeenCalledWith({
      id: authUser.id,
      email: authUser.email,
      name: "Aarav Kulkarni",
      role: "customer",
    });
    expect(mockOnConflictDoNothing).toHaveBeenCalledTimes(1);
    expect(ctx.dbUser).toEqual(dbUser);
  });

  it("falls back to cookie authentication when Authorization header is absent", async () => {
    const authUser = makeAuthUser();
    const dbUser = makeDbUser();

    mockGetUserCookie.mockResolvedValue({
      data: { user: authUser },
      error: null,
    });
    mockSelectLimit.mockResolvedValue([dbUser]);

    const req = new Request("http://localhost:3000/api/me");
    const ctx = await requireAuth(req);

    expect(mockGetUserCookie).toHaveBeenCalledTimes(1);
    expect(mockGetUserBearer).not.toHaveBeenCalled();
    expect(ctx.dbUser.id).toBe(authUser.id);
  });

  it("throws 401 when token or cookie authentication fails", async () => {
    mockGetUserBearer.mockResolvedValue({
      data: { user: null },
      error: new Error("JWT expired"),
    });

    const req = new Request("http://localhost:3000/api/me", {
      headers: { Authorization: "Bearer expired-token" },
    });

    await expect(requireAuth(req)).rejects.toMatchObject({
      name: "AuthError",
      status: 401,
    });
  });

  it("returns 409 when insert conflicts on email and no row exists for authUser.id", async () => {
    const authUser = makeAuthUser();

    mockGetUserBearer.mockResolvedValue({
      data: { user: authUser },
      error: null,
    });
    mockSelectLimit.mockResolvedValue([]);

    const req = new Request("http://localhost:3000/api/me", {
      headers: { Authorization: "Bearer valid-jwt-token" },
    });

    await expect(requireAuth(req)).rejects.toMatchObject({
      name: "AuthError",
      status: 409,
    });
  });

  it("throws 403 when user account is inactive", async () => {
    const authUser = makeAuthUser();
    const dbUser = makeDbUser({ isActive: false });

    mockGetUserCookie.mockResolvedValue({
      data: { user: authUser },
      error: null,
    });
    mockSelectLimit.mockResolvedValue([dbUser]);

    const req = new Request("http://localhost:3000/api/me");

    await expect(requireAuth(req)).rejects.toBeInstanceOf(AuthError);
    await expect(requireAuth(req)).rejects.toMatchObject({ status: 403 });
  });

  it("requireAdmin returns 403 for customers and allows admins", async () => {
    const authUser = makeAuthUser();

    mockGetUserCookie.mockResolvedValue({
      data: { user: authUser },
      error: null,
    });

    mockSelectLimit.mockResolvedValueOnce([makeDbUser({ role: "customer" })]);
    await expect(
      requireAdmin(new Request("http://localhost:3000/api/ops/test"))
    ).rejects.toMatchObject({
      name: "AuthError",
      status: 403,
    });

    const adminUser = makeDbUser({ role: "admin" });
    mockSelectLimit.mockResolvedValueOnce([adminUser]);
    const ctx = await requireAdmin(
      new Request("http://localhost:3000/api/ops/test")
    );
    expect(ctx.dbUser.role).toBe("admin");
  });

  it("normalizes +91 E.164 phone numbers and auto-provisions phone-only users with email: null", async () => {
    expect(normalizeIndianPhone("+919876543210")).toBe("9876543210");
    expect(normalizeIndianPhone("919876543210")).toBe("9876543210");
    expect(normalizeIndianPhone("+91 98765-43210")).toBe("9876543210");
    expect(normalizeIndianPhone("+14155552671")).toBeNull();

    const phoneAuthUser = {
      id: "33333333-3333-4333-8333-333333333333",
      email: undefined,
      phone: "+919876543210",
      user_metadata: {},
    };
    const phoneDbUser = makeDbUser({
      id: phoneAuthUser.id,
      email: null,
      phone: "9876543210",
      name: "Athang Customer",
    });

    mockGetUserBearer.mockResolvedValue({
      data: { user: phoneAuthUser },
      error: null,
    });
    mockSelectLimit.mockResolvedValueOnce([phoneDbUser]);

    const ctx = await requireAuth(
      new Request("http://localhost:3000/api/me", {
        headers: { Authorization: "Bearer phone-jwt" },
      })
    );

    expect(mockInsertValues).toHaveBeenCalledWith({
      id: phoneAuthUser.id,
      email: null,
      phone: "9876543210",
      name: "Athang Customer",
      role: "customer",
    });
    expect(ctx.dbUser.email).toBeNull();
    expect(ctx.dbUser.phone).toBe("9876543210");
  });

  it("throws 401 when both email and valid Indian phone are missing", async () => {
    mockGetUserBearer.mockResolvedValue({
      data: {
        user: {
          id: "44444444-4444-4444-8444-444444444444",
          email: undefined,
          phone: "+14155552671",
          user_metadata: {},
        },
      },
      error: null,
    });

    await expect(
      requireAuth(
        new Request("http://localhost:3000/api/me", {
          headers: { Authorization: "Bearer bad-phone-jwt" },
        })
      )
    ).rejects.toMatchObject({ name: "AuthError", status: 401 });
  });

  it("returns 409 when a phone-only user's phone collides with an existing account", async () => {
    mockGetUserBearer.mockResolvedValue({
      data: {
        user: {
          id: "55555555-5555-4555-8555-555555555555",
          email: undefined,
          phone: "+919876543210",
          user_metadata: {},
        },
      },
      error: null,
    });
    mockSelectLimit.mockResolvedValueOnce([]);

    await expect(
      requireAuth(
        new Request("http://localhost:3000/api/me", {
          headers: { Authorization: "Bearer conflict-phone-jwt" },
        })
      )
    ).rejects.toMatchObject({ name: "AuthError", status: 409 });
  });
});
