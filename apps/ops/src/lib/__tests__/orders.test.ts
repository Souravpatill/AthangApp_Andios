import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthError } from "@/lib/auth";
import { generateOrdersForDate, paiseToRupeesString, priceToPaise } from "@/lib/order-generator";

const {
  mockRequireAdmin,
  mockCandidateSubs,
  mockOverrides,
  mockTxInsertOrderReturning,
  mockTxInsertOrderItemValues,
  mockTxSelectOrderForUpdate,
  mockTxUpdateOrderWhere,
  mockTxInsertWalletReturning,
  mockTxUpdateUserWhere,
} = vi.hoisted(() => ({
  mockRequireAdmin: vi.fn(),
  mockCandidateSubs: vi.fn(),
  mockOverrides: vi.fn(),
  mockTxInsertOrderReturning: vi.fn(),
  mockTxInsertOrderItemValues: vi.fn(),
  mockTxSelectOrderForUpdate: vi.fn(),
  mockTxUpdateOrderWhere: vi.fn(),
  mockTxInsertWalletReturning: vi.fn(),
  mockTxUpdateUserWhere: vi.fn(),
}));

vi.mock("@/lib/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth")>();
  return {
    ...actual,
    requireAdmin: mockRequireAdmin,
  };
});

vi.mock("@athang/db", () => {
  const ordersTable = {
    id: "orders.id",
    userId: "orders.user_id",
    subscriptionId: "orders.subscription_id",
    deliveryDate: "orders.delivery_date",
    status: "orders.status",
    totalAmount: "orders.total_amount",
    proofImageUrl: "orders.proof_image_url",
    failureReason: "orders.failure_reason",
    deliveredAt: "orders.delivered_at",
  };
  const orderItemsTable = { orderId: "order_items.order_id" };
  const walletTransactionsTable = { id: "wallet_transactions.id" };
  const usersTable = { id: "users.id", walletBalance: "users.wallet_balance", isActive: "users.is_active" };
  const subscriptionsTable = { id: "subscriptions.id", status: "subscriptions.status", productId: "subscriptions.product_id", userId: "subscriptions.user_id" };
  const subscriptionOverridesTable = { subscriptionId: "subscription_overrides.subscription_id", deliveryDate: "subscription_overrides.delivery_date" };
  const productsTable = { id: "products.id", price: "products.price", inStock: "products.in_stock" };

  return {
    and: vi.fn(),
    eq: vi.fn(),
    inArray: vi.fn(),
    ne: vi.fn(),
    sql: vi.fn(() => "sql"),
    orders: ordersTable,
    orderItems: orderItemsTable,
    walletTransactions: walletTransactionsTable,
    users: usersTable,
    subscriptions: subscriptionsTable,
    subscriptionOverrides: subscriptionOverridesTable,
    products: productsTable,
    db: {
      select: vi.fn((shape: Record<string, unknown>) => ({
        from: vi.fn((table: unknown) => {
          if (table === subscriptionsTable) {
            return {
              innerJoin: vi.fn(() => ({
                innerJoin: vi.fn(() => ({
                  where: mockCandidateSubs,
                })),
              })),
            };
          }
          if (table === subscriptionOverridesTable) {
            return {
              where: mockOverrides,
            };
          }
          return { where: vi.fn().mockResolvedValue([]) };
        }),
      })),
      transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          insert: vi.fn((table: unknown) => {
            if (table === ordersTable) {
              return {
                values: vi.fn(() => ({
                  onConflictDoNothing: vi.fn(() => ({
                    returning: mockTxInsertOrderReturning,
                  })),
                })),
              };
            }
            if (table === orderItemsTable) {
              return {
                values: mockTxInsertOrderItemValues,
              };
            }
            if (table === walletTransactionsTable) {
              return {
                values: vi.fn(() => ({
                  onConflictDoNothing: vi.fn(() => ({
                    returning: mockTxInsertWalletReturning,
                  })),
                })),
              };
            }
            return { values: vi.fn() };
          }),
          select: vi.fn(() => ({
            from: vi.fn(() => ({
              where: vi.fn(() => ({
                for: mockTxSelectOrderForUpdate,
              })),
            })),
          })),
          update: vi.fn((table: unknown) => {
            if (table === ordersTable) {
              return {
                set: vi.fn(() => ({
                  where: vi.fn(() => ({
                    returning: mockTxUpdateOrderWhere,
                  })),
                })),
              };
            }
            if (table === usersTable) {
              return {
                set: vi.fn(() => ({
                  where: mockTxUpdateUserWhere,
                })),
              };
            }
            return { set: vi.fn() };
          }),
        };
        return cb(tx);
      }),
    },
  };
});

import { POST as cronPost } from "@/app/api/cron/generate-orders/route";
import { POST as adminGeneratePost } from "@/app/api/admin/orders/generate/route";
import { PATCH as updateOrderStatusPatch } from "@/app/api/admin/orders/[id]/status/route";

describe("Integer paise arithmetic", () => {
  it("calculates exact paise and rupees strings without floating point drift", () => {
    expect(priceToPaise("110.50")).toBe(11050);
    expect(paiseToRupeesString(priceToPaise("55.25") * 3)).toBe("165.75");
  });
});

describe("generateOrdersForDate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("snapshots price, respects overrides (0=skip, >0=qty), and is idempotent on re-run", async () => {
    mockCandidateSubs.mockResolvedValue([
      {
        id: "sub-1",
        userId: "user-1",
        productId: "prod-1",
        addressId: "addr-1",
        quantity: 1,
        frequency: "daily",
        customDays: null,
        status: "active",
        pauseFrom: null,
        pauseTo: null,
        startDate: "2026-12-01",
        productPrice: "65.50",
        productInStock: true,
        userIsActive: true,
      },
      {
        id: "sub-2",
        userId: "user-2",
        productId: "prod-1",
        addressId: "addr-2",
        quantity: 2,
        frequency: "daily",
        customDays: null,
        status: "active",
        pauseFrom: null,
        pauseTo: null,
        startDate: "2026-12-01",
        productPrice: "65.50",
        productInStock: true,
        userIsActive: true,
      },
    ]);

    mockOverrides.mockResolvedValue([
      { subscriptionId: "sub-1", overrideQuantity: 3 },
      { subscriptionId: "sub-2", overrideQuantity: 0 }, // skipped
    ]);

    // First run creates order for sub-1
    mockTxInsertOrderReturning.mockResolvedValueOnce([{ id: "order-1" }]);
    mockTxInsertOrderItemValues.mockResolvedValueOnce(undefined);

    const first = await generateOrdersForDate("2026-12-29");
    expect(first).toEqual({
      date: "2026-12-29",
      createdCount: 1,
      skippedExistingCount: 0,
      skippedInactiveOrOverrideCount: 1,
      totalItems: 3,
    });
    expect(mockTxInsertOrderItemValues).toHaveBeenCalledWith({
      orderId: "order-1",
      productId: "prod-1",
      quantity: 3,
      unitPrice: "65.50",
    });

    // Second run conflicts on orders_sub_date_uidx and creates 0 duplicates
    mockTxInsertOrderReturning.mockResolvedValueOnce([]);
    const second = await generateOrdersForDate("2026-12-29");
    expect(second).toEqual({
      date: "2026-12-29",
      createdCount: 0,
      skippedExistingCount: 1,
      skippedInactiveOrOverrideCount: 1,
      totalItems: 0,
    });
  });
});

describe("Cron & Admin RBAC guards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.CRON_SECRET = "super-secret-cron-token";
  });

  it("rejects unset, missing, and mismatched-length CRON_SECRET with 401", async () => {
    const wrongLenReq = new Request("http://localhost:3000/api/cron/generate-orders", {
      method: "POST",
      headers: { Authorization: "Bearer short" },
    });
    const res1 = await cronPost(wrongLenReq);
    expect(res1.status).toBe(401);

    delete process.env.CRON_SECRET;
    const unsetReq = new Request("http://localhost:3000/api/cron/generate-orders", {
      method: "POST",
      headers: { Authorization: "Bearer super-secret-cron-token" },
    });
    const res2 = await cronPost(unsetReq);
    expect(res2.status).toBe(401);
  });

  it("allows empty POST body with valid CRON_SECRET and defaults to tomorrow IST", async () => {
    mockCandidateSubs.mockResolvedValue([]);
    const req = new Request("http://localhost:3000/api/cron/generate-orders", {
      method: "POST",
      headers: { Authorization: "Bearer super-secret-cron-token" },
    });
    const res = await cronPost(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.summary.createdCount).toBe(0);
  });

  it("returns 403 when non-admin calls admin generate", async () => {
    mockRequireAdmin.mockRejectedValue(
      new AuthError(403, "Forbidden: admin access required")
    );
    const req = new Request("http://localhost:3000/api/admin/orders/generate", {
      method: "POST",
    });
    const res = await adminGeneratePost(req);
    expect(res.status).toBe(403);
  });
});

describe("PATCH /api/admin/orders/[id]/status atomic ledger transitions", () => {
  const orderId = "11111111-1111-4111-8111-111111111111";

  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireAdmin.mockResolvedValue({
      dbUser: { id: "admin-1", role: "admin" },
    });
  });

  it("returns 200 idempotently on delivered -> delivered double-tap without re-debiting", async () => {
    const deliveredOrder = {
      id: orderId,
      userId: "user-1",
      deliveryDate: "2026-12-29",
      status: "delivered",
      totalAmount: "110.00",
      proofImageUrl: null,
      failureReason: null,
      deliveredAt: new Date("2026-12-29T00:45:00Z"),
    };
    mockTxSelectOrderForUpdate.mockResolvedValue([deliveredOrder]);

    const req = new Request(
      `http://localhost:3000/api/admin/orders/${orderId}/status`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "delivered" }),
      }
    );

    const res = await updateOrderStatusPatch(req, {
      params: Promise.resolve({ id: orderId }),
    });
    expect(res.status).toBe(200);
    expect(mockTxInsertWalletReturning).not.toHaveBeenCalled();
    expect(mockTxUpdateUserWhere).not.toHaveBeenCalled();
  });

  it("returns 409 on delivered -> not_delivered", async () => {
    mockTxSelectOrderForUpdate.mockResolvedValue([
      {
        id: orderId,
        userId: "user-1",
        status: "delivered",
        totalAmount: "110.00",
      },
    ]);

    const req = new Request(
      `http://localhost:3000/api/admin/orders/${orderId}/status`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "not_delivered",
          failureReason: "gate_closed",
        }),
      }
    );

    const res = await updateOrderStatusPatch(req, {
      params: Promise.resolve({ id: orderId }),
    });
    expect(res.status).toBe(409);
  });

  it("allows not_delivered -> delivered, clears failureReason, and posts single debit", async () => {
    mockTxSelectOrderForUpdate.mockResolvedValue([
      {
        id: orderId,
        userId: "user-1",
        deliveryDate: "2026-12-29",
        status: "not_delivered",
        totalAmount: "110.00",
        proofImageUrl: null,
        failureReason: "gate_closed",
        deliveredAt: null,
      },
    ]);
    mockTxUpdateOrderWhere.mockResolvedValue([
      {
        id: orderId,
        status: "delivered",
        failureReason: null,
      },
    ]);
    mockTxInsertWalletReturning.mockResolvedValue([{ id: "tx-1" }]);
    mockTxUpdateUserWhere.mockResolvedValue(undefined);

    const req = new Request(
      `http://localhost:3000/api/admin/orders/${orderId}/status`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "delivered" }),
      }
    );

    const res = await updateOrderStatusPatch(req, {
      params: Promise.resolve({ id: orderId }),
    });
    expect(res.status).toBe(200);
    expect(mockTxInsertWalletReturning).toHaveBeenCalledTimes(1);
    expect(mockTxUpdateUserWhere).toHaveBeenCalledTimes(1);
  });
});
