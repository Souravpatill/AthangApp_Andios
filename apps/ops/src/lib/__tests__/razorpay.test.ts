import crypto from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthError } from "@/lib/auth";

const {
  mockRequireAuth,
  mockInsertPaymentIntentsValues,
  mockUpdatePaymentIntentsSetWhere,
  mockTxSelectIntentForUpdate,
  mockTxSelectUserForUpdate,
  mockTxInsertWalletReturning,
  mockTxUpdateUserReturning,
  mockTxUpdateIntentWhere,
} = vi.hoisted(() => ({
  mockRequireAuth: vi.fn(),
  mockInsertPaymentIntentsValues: vi.fn(),
  mockUpdatePaymentIntentsSetWhere: vi.fn(),
  mockTxSelectIntentForUpdate: vi.fn(),
  mockTxSelectUserForUpdate: vi.fn(),
  mockTxInsertWalletReturning: vi.fn(),
  mockTxUpdateUserReturning: vi.fn(),
  mockTxUpdateIntentWhere: vi.fn(),
}));

vi.mock("@/lib/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth")>();
  return {
    ...actual,
    requireAuth: mockRequireAuth,
  };
});

vi.mock("@athang/db", () => {
  const usersTable = { id: "users.id", walletBalance: "users.wallet_balance" };
  const walletTransactionsTable = {
    id: "wallet_transactions.id",
    idempotencyKey: "wallet_transactions.idempotency_key",
  };
  const paymentIntentsTable = {
    id: "payment_intents.id",
    userId: "payment_intents.user_id",
    razorpayOrderId: "payment_intents.razorpay_order_id",
    amountPaise: "payment_intents.amount_paise",
    currency: "payment_intents.currency",
    status: "payment_intents.status",
    paymentMethod: "payment_intents.payment_method",
  };

  return {
    and: vi.fn((...args: unknown[]) => ({ and: args })),
    eq: vi.fn((col: unknown, val: unknown) => ({ eq: [col, val] })),
    ne: vi.fn((col: unknown, val: unknown) => ({ ne: [col, val] })),
    sql: vi.fn(() => "sql"),
    users: usersTable,
    walletTransactions: walletTransactionsTable,
    paymentIntents: paymentIntentsTable,
    db: {
      insert: vi.fn(() => ({
        values: mockInsertPaymentIntentsValues,
      })),
      update: vi.fn(() => ({
        set: vi.fn(() => ({
          where: mockUpdatePaymentIntentsSetWhere,
        })),
      })),
      transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          select: vi.fn(() => ({
            from: vi.fn((table: unknown) => {
              if (table === paymentIntentsTable) {
                return {
                  where: vi.fn(() => ({
                    for: mockTxSelectIntentForUpdate,
                  })),
                };
              }
              return {
                where: vi.fn(() => ({
                  for: mockTxSelectUserForUpdate,
                })),
              };
            }),
          })),
          insert: vi.fn(() => ({
            values: vi.fn((vals: unknown) => ({
              onConflictDoNothing: vi.fn(() => ({
                returning: () => mockTxInsertWalletReturning(vals),
              })),
            })),
          })),
          update: vi.fn((table: unknown) => ({
            set: vi.fn(() => ({
              where:
                table === usersTable
                  ? vi.fn(() => ({
                      returning: mockTxUpdateUserReturning,
                    }))
                  : mockTxUpdateIntentWhere,
            })),
          })),
        };
        return cb(tx);
      }),
    },
  };
});

import { POST as orderPost } from "@/app/api/payments/razorpay/order/route";
import { POST as verifyPost } from "@/app/api/payments/razorpay/verify/route";
import { POST as webhookPost } from "@/app/api/webhooks/razorpay/route";
import {
  createCheckoutUrlParams,
  isAllowedAppReturnUrl,
  verifyCheckoutUrlParams,
} from "@/lib/razorpay";

const KEY_ID = "rzp_test_athang123";
const KEY_SECRET = "test_key_secret_athang_12345";
const WEBHOOK_SECRET = "test_webhook_secret_athang_67890";

function signPayment(orderId: string, paymentId: string): string {
  return crypto
    .createHmac("sha256", KEY_SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");
}

function signWebhook(rawBody: string, secret = WEBHOOK_SECRET): string {
  return crypto
    .createHmac("sha256", secret)
    .update(rawBody)
    .digest("hex");
}

describe("Sprint 2: Razorpay UPI-First Wallet Top-Ups", () => {
  const userId = "11111111-1111-4111-8111-111111111111";

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.RAZORPAY_KEY_ID = KEY_ID;
    process.env.RAZORPAY_KEY_SECRET = KEY_SECRET;
    process.env.RAZORPAY_WEBHOOK_SECRET = WEBHOOK_SECRET;
    process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID = KEY_ID;

    mockRequireAuth.mockResolvedValue({
      dbUser: { id: userId, role: "customer", walletBalance: "0.00" },
    });
    mockInsertPaymentIntentsValues.mockResolvedValue(undefined);
    mockUpdatePaymentIntentsSetWhere.mockResolvedValue(undefined);
    mockTxUpdateIntentWhere.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns 401 for unauthenticated order creation", async () => {
    mockRequireAuth.mockRejectedValue(
      new AuthError(401, "Authentication required")
    );

    const req = new Request("http://localhost:3000/api/payments/razorpay/order", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ amountPaise: 50000 }),
    });

    const res = await orderPost(req);
    expect(res.status).toBe(401);
  });

  it("returns 400 for invalid amount bounds (< ₹100, > ₹50,000, non-integer)", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    for (const amountPaise of [9999, 5_000_001, 10000.5]) {
      const req = new Request(
        "http://localhost:3000/api/payments/razorpay/order",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ amountPaise }),
        }
      );

      const res = await orderPost(req);
      expect(res.status).toBe(400);
    }

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("creates Razorpay order, persists payment_intent, and returns signed checkoutPath", async () => {
    const fetchSpy = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          id: "order_rzp_100",
          amount: 50000,
          currency: "INR",
          status: "created",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );
    vi.stubGlobal("fetch", fetchSpy);

    const req = new Request("http://localhost:3000/api/payments/razorpay/order", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ amountPaise: 50000 }),
    });

    const res = await orderPost(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.orderId).toBe("order_rzp_100");
    expect(body.amountPaise).toBe(50000);
    expect(body.currency).toBe("INR");
    expect(body.keyId).toBe(KEY_ID);
    expect(body.checkoutPath).toMatch(/^\/pay\/order_rzp_100\?exp=\d+&sig=[0-9a-f]{64}$/);
    expect(mockInsertPaymentIntentsValues).toHaveBeenCalledTimes(1);
  });

  it("returns 401 on tampered webhook body or malformed X-Razorpay-Signature", async () => {
    const originalBody = JSON.stringify({
      event: "payment.captured",
      payload: {
        payment: {
          entity: {
            id: "pay_123",
            order_id: "order_123",
            amount: 50000,
            currency: "INR",
            method: "upi",
          },
        },
      },
    });
    const validSig = signWebhook(originalBody);
    const tamperedBody = originalBody.replace("50000", "900000");

    const tamperedReq = new Request(
      "http://localhost:3000/api/webhooks/razorpay",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-razorpay-signature": validSig,
        },
        body: tamperedBody,
      }
    );

    const tamperedRes = await webhookPost(tamperedReq);
    expect(tamperedRes.status).toBe(401);

    const malformedReq = new Request(
      "http://localhost:3000/api/webhooks/razorpay",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-razorpay-signature": "not-even-hex",
        },
        body: originalBody,
      }
    );

    const malformedRes = await webhookPost(malformedReq);
    expect(malformedRes.status).toBe(401);
    expect(mockTxInsertWalletReturning).not.toHaveBeenCalled();
  });

  it("credits wallet once when client verify and Razorpay webhook race for the same paymentId", async () => {
    const orderId = "order_race_001";
    const paymentId = "pay_race_001";
    const seenKeys = new Set<string>();

    mockTxSelectIntentForUpdate.mockResolvedValue([
      {
        id: "intent-1",
        userId,
        amountPaise: 50000,
        currency: "INR",
        status: "created",
        paymentMethod: null,
      },
    ]);

    let currentBalance = "100.00";
    mockTxSelectUserForUpdate.mockImplementation(async () => [
      { id: userId, walletBalance: currentBalance },
    ]);

    mockTxInsertWalletReturning.mockImplementation(
      async (vals: { idempotencyKey: string }) => {
        if (seenKeys.has(vals.idempotencyKey)) {
          return [];
        }
        seenKeys.add(vals.idempotencyKey);
        return [{ id: "wallet-tx-1" }];
      }
    );

    mockTxUpdateUserReturning.mockImplementation(async () => {
      currentBalance = "600.00";
      return [{ walletBalance: currentBalance }];
    });

    const verifyReq = new Request(
      "http://localhost:3000/api/payments/razorpay/verify",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          razorpayOrderId: orderId,
          razorpayPaymentId: paymentId,
          razorpaySignature: signPayment(orderId, paymentId),
        }),
      }
    );

    const webhookPayload = JSON.stringify({
      event: "payment.captured",
      payload: {
        payment: {
          entity: {
            id: paymentId,
            order_id: orderId,
            amount: 50000,
            currency: "INR",
            method: "upi",
          },
        },
      },
    });
    const webhookReq = new Request(
      "http://localhost:3000/api/webhooks/razorpay",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-razorpay-signature": signWebhook(webhookPayload),
        },
        body: webhookPayload,
      }
    );

    const [verifyRes, webhookRes] = await Promise.all([
      verifyPost(verifyReq),
      webhookPost(webhookReq),
    ]);

    expect(verifyRes.status).toBe(200);
    expect(webhookRes.status).toBe(200);

    const verifyBody = await verifyRes.json();
    const webhookBody = await webhookRes.json();

    expect(verifyBody.ok).toBe(true);
    expect(webhookBody.ok).toBe(true);
    expect([verifyBody.alreadyProcessed, webhookBody.alreadyProcessed].sort()).toEqual([
      false,
      true,
    ]);

    expect(seenKeys.has(`razorpay_payment:${paymentId}`)).toBe(true);
    expect(mockTxUpdateUserReturning).toHaveBeenCalledTimes(1);
    expect(currentBalance).toBe("600.00");
  });

  it("rejects verify when order belongs to a different user (403)", async () => {
    mockTxSelectIntentForUpdate.mockResolvedValue([
      {
        id: "intent-other",
        userId: "99999999-9999-4999-8999-999999999999",
        amountPaise: 50000,
        currency: "INR",
        status: "created",
        paymentMethod: null,
      },
    ]);

    const req = new Request(
      "http://localhost:3000/api/payments/razorpay/verify",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          razorpayOrderId: "order_other_1",
          razorpayPaymentId: "pay_other_1",
          razorpaySignature: signPayment("order_other_1", "pay_other_1"),
        }),
      }
    );

    const res = await verifyPost(req);
    expect(res.status).toBe(403);
    expect(mockTxUpdateUserReturning).not.toHaveBeenCalled();
  });

  it("validates short-lived HMAC checkout URL tokens and allowlisted returnUrls", () => {
    const now = 1_700_000_000_000;
    const { exp, sig } = createCheckoutUrlParams("order_abc", undefined, now);

    expect(
      verifyCheckoutUrlParams("order_abc", exp, sig, undefined, now + 1000)
    ).toBe(true);
    expect(
      verifyCheckoutUrlParams("order_other", exp, sig, undefined, now + 1000)
    ).toBe(false);
    expect(
      verifyCheckoutUrlParams("order_abc", exp, sig, undefined, Number(exp) + 1)
    ).toBe(false);
    expect(
      verifyCheckoutUrlParams("order_abc", exp, "bad-sig", undefined, now + 1000)
    ).toBe(false);

    const expoGoUrl = "exp://192.168.1.42:8081/--/passbook";
    const signedExpo = createCheckoutUrlParams("order_abc", expoGoUrl, now);
    expect(
      verifyCheckoutUrlParams(
        "order_abc",
        signedExpo.exp,
        signedExpo.sig,
        expoGoUrl,
        now + 1000
      )
    ).toBe(true);
    expect(
      verifyCheckoutUrlParams(
        "order_abc",
        signedExpo.exp,
        signedExpo.sig,
        "exp://192.168.1.42:8081/--/other",
        now + 1000
      )
    ).toBe(false);
    expect(
      verifyCheckoutUrlParams(
        "order_abc",
        signedExpo.exp,
        signedExpo.sig,
        encodeURIComponent(expoGoUrl),
        now + 1000
      )
    ).toBe(false);

    expect(isAllowedAppReturnUrl("athang://passbook")).toBe(true);
    expect(isAllowedAppReturnUrl("athang://passbook?foo=1")).toBe(true);
    expect(isAllowedAppReturnUrl("athang://evil")).toBe(false);
    expect(isAllowedAppReturnUrl("exp://localhost:8081/--/passbook")).toBe(true);
    expect(isAllowedAppReturnUrl("exp://10.0.2.2:8081/--/passbook")).toBe(true);
    expect(isAllowedAppReturnUrl("exp://my-app.exp.direct:80/--/passbook")).toBe(
      true
    );
    expect(isAllowedAppReturnUrl("exp://evil.com/passbook")).toBe(false);
    expect(isAllowedAppReturnUrl("https://evil.com/passbook")).toBe(false);
  });

  it("payment.failed webhook guards against overwriting captured intents, and failed intents can still be captured later", async () => {
    const failedPayload = JSON.stringify({
      event: "payment.failed",
      payload: {
        payment: {
          entity: {
            id: "pay_fail_1",
            order_id: "order_fail_1",
            amount: 50000,
            currency: "INR",
            method: "upi",
          },
        },
      },
    });

    const failedRes = await webhookPost(
      new Request("http://localhost:3000/api/webhooks/razorpay", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-razorpay-signature": signWebhook(failedPayload),
        },
        body: failedPayload,
      })
    );
    expect(failedRes.status).toBe(200);
    expect(mockUpdatePaymentIntentsSetWhere).toHaveBeenCalledTimes(1);

    const { ne } = await import("@athang/db");
    expect(ne).toHaveBeenCalledWith("payment_intents.status", "captured");

    // Later payment.captured for a previously failed intent still credits once
    mockTxSelectIntentForUpdate.mockResolvedValue([
      {
        id: "intent-failed-1",
        userId,
        amountPaise: 50000,
        currency: "INR",
        status: "failed",
        paymentMethod: "upi",
      },
    ]);
    mockTxSelectUserForUpdate.mockResolvedValue([
      { id: userId, walletBalance: "0.00" },
    ]);
    mockTxInsertWalletReturning.mockResolvedValue([{ id: "tx-recovered-1" }]);
    mockTxUpdateUserReturning.mockResolvedValue([{ walletBalance: "500.00" }]);

    const capturedPayload = JSON.stringify({
      event: "payment.captured",
      payload: {
        payment: {
          entity: {
            id: "pay_recovered_1",
            order_id: "order_fail_1",
            amount: 50000,
            currency: "INR",
            method: "upi",
          },
        },
      },
    });

    const capturedRes = await webhookPost(
      new Request("http://localhost:3000/api/webhooks/razorpay", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-razorpay-signature": signWebhook(capturedPayload),
        },
        body: capturedPayload,
      })
    );
    expect(capturedRes.status).toBe(200);
    const body = await capturedRes.json();
    expect(body.ok).toBe(true);
    expect(body.alreadyProcessed).toBe(false);
    expect(mockTxUpdateUserReturning).toHaveBeenCalledTimes(1);
  });
});
