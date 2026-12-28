import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockRequireAuth, mockWhere, mockLimit } = vi.hoisted(() => ({
  mockRequireAuth: vi.fn(),
  mockWhere: vi.fn(),
  mockLimit: vi.fn(),
}));

vi.mock("@/lib/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth")>();
  return {
    ...actual,
    requireAuth: mockRequireAuth,
  };
});

vi.mock("@athang/db", () => ({
  eq: vi.fn((col, val) => ({ col, val })),
  desc: vi.fn(),
  walletTransactions: {
    id: "wallet_transactions.id",
    userId: "wallet_transactions.user_id",
    orderId: "wallet_transactions.order_id",
    type: "wallet_transactions.type",
    amount: "wallet_transactions.amount",
    paymentRef: "wallet_transactions.payment_ref",
    note: "wallet_transactions.note",
    createdAt: "wallet_transactions.created_at",
  },
  db: {
    select: vi.fn(() => ({
      from: vi.fn(() => ({
        where: mockWhere.mockReturnValue({
          orderBy: vi.fn(() => ({
            limit: mockLimit,
          })),
        }),
      })),
    })),
  },
}));

import { GET as getMyTransactions } from "@/app/api/me/transactions/route";

describe("GET /api/me/transactions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireAuth.mockResolvedValue({
      dbUser: {
        id: "auth-user-1",
        walletBalance: "-150.00",
      },
    });
    mockLimit.mockResolvedValue([]);
  });

  it("strictly scopes transactions to dbUser.id even if userId query param is supplied", async () => {
    const req = new Request(
      "http://localhost:3000/api/me/transactions?userId=someone-else&limit=250"
    );

    const res = await getMyTransactions(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.walletBalance).toBe("-150.00");
    expect(mockWhere).toHaveBeenCalledWith({
      col: "wallet_transactions.user_id",
      val: "auth-user-1",
    });
    expect(mockLimit).toHaveBeenCalledWith(100); // clamped to MAX_LIMIT
  });
});
