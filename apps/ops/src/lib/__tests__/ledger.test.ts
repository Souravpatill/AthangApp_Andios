import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthError } from "@/lib/auth";

const {
  mockRequireAdmin,
  mockTxSelectUserForUpdate,
  mockTxInsertWalletReturning,
  mockTxSelectExistingWalletLimit,
  mockTxUpdateUserReturning,
} = vi.hoisted(() => ({
  mockRequireAdmin: vi.fn(),
  mockTxSelectUserForUpdate: vi.fn(),
  mockTxInsertWalletReturning: vi.fn(),
  mockTxSelectExistingWalletLimit: vi.fn(),
  mockTxUpdateUserReturning: vi.fn(),
}));

vi.mock("@/lib/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth")>();
  return {
    ...actual,
    requireAdmin: mockRequireAdmin,
  };
});

vi.mock("@athang/db", () => {
  const usersTable = { id: "users.id", walletBalance: "users.wallet_balance" };
  const walletTransactionsTable = {
    id: "wallet_transactions.id",
    idempotencyKey: "wallet_transactions.idempotency_key",
  };

  return {
    eq: vi.fn(),
    sql: vi.fn(() => "sql"),
    users: usersTable,
    walletTransactions: walletTransactionsTable,
    db: {
      transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          select: vi.fn(() => ({
            from: vi.fn((table: unknown) => {
              if (table === usersTable) {
                return {
                  where: vi.fn(() => ({
                    for: mockTxSelectUserForUpdate,
                  })),
                };
              }
              return {
                where: vi.fn(() => ({
                  limit: mockTxSelectExistingWalletLimit,
                })),
              };
            }),
          })),
          insert: vi.fn(() => ({
            values: vi.fn(() => ({
              onConflictDoNothing: vi.fn(() => ({
                returning: mockTxInsertWalletReturning,
              })),
            })),
          })),
          update: vi.fn(() => ({
            set: vi.fn(() => ({
              where: vi.fn(() => ({
                returning: mockTxUpdateUserReturning,
              })),
            })),
          })),
        };
        return cb(tx);
      }),
    },
  };
});

import { POST as creditPost } from "@/app/api/admin/ledger/credit/route";

describe("POST /api/admin/ledger/credit", () => {
  const userId = "11111111-1111-4111-8111-111111111111";
  const idempotencyKey = "22222222-2222-4222-8222-222222222222";

  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireAdmin.mockResolvedValue({
      dbUser: { id: "admin-1", role: "admin" },
    });
  });

  it("returns 403 for non-admin callers", async () => {
    mockRequireAdmin.mockRejectedValue(
      new AuthError(403, "Forbidden: admin access required")
    );

    const req = new Request("http://localhost:3000/api/admin/ledger/credit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        userId,
        amount: "500.00",
        idempotencyKey,
      }),
    });

    const res = await creditPost(req);
    expect(res.status).toBe(403);
  });

  it("returns 400 for non-positive or >2-decimal amounts", async () => {
    const req = new Request("http://localhost:3000/api/admin/ledger/credit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        userId,
        amount: "0.00",
        idempotencyKey,
      }),
    });
    expect((await creditPost(req)).status).toBe(400);

    const reqBadDecimals = new Request(
      "http://localhost:3000/api/admin/ledger/credit",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId,
          amount: "100.123",
          idempotencyKey,
        }),
      }
    );
    expect((await creditPost(reqBadDecimals)).status).toBe(400);
  });

  it("returns 404 when customer does not exist", async () => {
    mockTxSelectUserForUpdate.mockResolvedValue([]);

    const req = new Request("http://localhost:3000/api/admin/ledger/credit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        userId,
        amount: "500",
        idempotencyKey,
      }),
    });

    const res = await creditPost(req);
    expect(res.status).toBe(404);
  });

  it("credits once on first request and returns alreadyProcessed: true on duplicate idempotencyKey", async () => {
    mockTxSelectUserForUpdate.mockResolvedValueOnce([
      { id: userId, walletBalance: "-220.00" },
    ]);
    mockTxInsertWalletReturning.mockResolvedValueOnce([
      { id: "tx-1", amount: "500.00", idempotencyKey },
    ]);
    mockTxUpdateUserReturning.mockResolvedValueOnce([
      { walletBalance: "280.00" },
    ]);

    const payload = JSON.stringify({
      userId,
      amount: "500",
      idempotencyKey,
      paymentRef: "UPI-12345",
      note: "Cash/UPI settled",
    });

    const res1 = await creditPost(
      new Request("http://localhost:3000/api/admin/ledger/credit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload,
      })
    );
    expect(res1.status).toBe(200);
    const body1 = await res1.json();
    expect(body1.alreadyProcessed).toBe(false);
    expect(body1.walletBalance).toBe("280.00");
    expect(mockTxUpdateUserReturning).toHaveBeenCalledTimes(1);

    // Duplicate retry with same idempotencyKey
    mockTxSelectUserForUpdate.mockResolvedValueOnce([
      { id: userId, walletBalance: "280.00" },
    ]);
    mockTxInsertWalletReturning.mockResolvedValueOnce([]);
    mockTxSelectExistingWalletLimit.mockResolvedValueOnce([
      { id: "tx-1", amount: "500.00", idempotencyKey },
    ]);

    const res2 = await creditPost(
      new Request("http://localhost:3000/api/admin/ledger/credit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload,
      })
    );
    expect(res2.status).toBe(200);
    const body2 = await res2.json();
    expect(body2.alreadyProcessed).toBe(true);
    expect(body2.walletBalance).toBe("280.00");
    expect(mockTxUpdateUserReturning).toHaveBeenCalledTimes(1); // Not called again
  });
});
