import crypto from "node:crypto";
import { db, eq, paymentIntents, sql, users, walletTransactions } from "@athang/db";

const RAZORPAY_ORDERS_URL = "https://api.razorpay.com/v1/orders";
const RAZORPAY_TIMEOUT_MS = 10_000;
const CHECKOUT_LINK_TTL_MS = 30 * 60 * 1000; // 30 minutes

export class RazorpayConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RazorpayConfigError";
  }
}

export class RazorpayApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "RazorpayApiError";
    this.status = status;
  }
}

export class PaymentIntentError extends Error {
  readonly status: 400 | 403 | 404;

  constructor(status: 400 | 403 | 404, message: string) {
    super(message);
    this.name = "PaymentIntentError";
    this.status = status;
  }
}

export interface RazorpayOrderResponse {
  id: string;
  amount: number;
  currency: string;
  receipt?: string;
  status: string;
}

export function getRazorpayServerConfig(): {
  keyId: string;
  keySecret: string;
} {
  const keyId =
    process.env.RAZORPAY_KEY_ID?.trim() ||
    process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID?.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();

  if (!keyId || !keySecret) {
    throw new RazorpayConfigError(
      "Razorpay server credentials (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET) are not configured"
    );
  }

  return { keyId, keySecret };
}

export function getRazorpayWebhookSecret(): string {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
  if (!secret) {
    throw new RazorpayConfigError(
      "RAZORPAY_WEBHOOK_SECRET is not configured"
    );
  }
  return secret;
}

/**
 * Constant-time hex signature comparison using SHA-256 digests so
 * malformed or wrong-length signatures never throw and always return false.
 */
export function timingSafeEqualHex(
  expectedHex: string,
  actualHex: string | null | undefined
): boolean {
  if (!actualHex || typeof actualHex !== "string") return false;
  const normalizedActual = actualHex.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(normalizedActual)) return false;

  const expectedBuf = Buffer.from(expectedHex.toLowerCase(), "hex");
  const actualBuf = Buffer.from(normalizedActual, "hex");
  if (expectedBuf.length === 0 || expectedBuf.length !== actualBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

export function verifyRazorpayPaymentSignature(params: {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}): boolean {
  const { keySecret } = getRazorpayServerConfig();
  const expected = crypto
    .createHmac("sha256", keySecret)
    .update(`${params.razorpayOrderId}|${params.razorpayPaymentId}`)
    .digest("hex");

  return timingSafeEqualHex(expected, params.razorpaySignature);
}

export function verifyRazorpayWebhookSignature(
  rawBody: string,
  signatureHeader: string | null | undefined
): boolean {
  const webhookSecret = getRazorpayWebhookSecret();
  const expected = crypto
    .createHmac("sha256", webhookSecret)
    .update(rawBody)
    .digest("hex");

  return timingSafeEqualHex(expected, signatureHeader);
}

function getCheckoutSigningSecret(): string {
  const { keySecret } = getRazorpayServerConfig();
  return keySecret;
}

export function createCheckoutUrlParams(
  orderId: string,
  returnUrl?: string,
  nowMs = Date.now()
): { exp: string; sig: string } {
  const normalizedReturnUrl = returnUrl?.trim() ?? "";
  if (normalizedReturnUrl && !isAllowedAppReturnUrl(normalizedReturnUrl)) {
    throw new PaymentIntentError(400, "Invalid returnUrl");
  }

  const exp = String(nowMs + CHECKOUT_LINK_TTL_MS);
  const sig = crypto
    .createHmac("sha256", getCheckoutSigningSecret())
    .update(`checkout:${orderId}:${exp}:${normalizedReturnUrl}`)
    .digest("hex");
  return { exp, sig };
}

function isPrivateIpv4(hostname: string): boolean {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(hostname);
  if (!match) return false;
  const octets = match.slice(1).map(Number);
  if (octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return false;
  }
  const [a = 0, b = 0] = octets;
  if (a === 10) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  return false;
}

export function isAllowedAppReturnUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 500 || /\s/.test(trimmed)) {
    return false;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (parsed.protocol === "athang:") {
    return parsed.hostname.toLowerCase() === "passbook";
  }

  if (parsed.protocol === "exp:" || parsed.protocol === "exps:") {
    const host = parsed.hostname.toLowerCase();
    if (!host) return false;
    if (host === "localhost" || host === "127.0.0.1") return true;
    if (/^[a-z0-9-]+(\.[a-z0-9-]+)*\.exp\.direct$/.test(host)) return true;
    return isPrivateIpv4(host);
  }

  return false;
}

export function verifyCheckoutUrlParams(
  orderId: string,
  expRaw: string | undefined | null,
  sigRaw: string | undefined | null,
  returnUrlRaw?: string | null,
  nowMs = Date.now()
): boolean {
  if (!expRaw || !sigRaw) return false;
  if (!/^\d+$/.test(expRaw)) return false;

  const expMs = Number(expRaw);
  if (!Number.isSafeInteger(expMs) || expMs < nowMs) {
    return false;
  }

  // Use raw decoded query value once (never decodeURIComponent again)
  const normalizedReturnUrl = returnUrlRaw ?? "";
  if (
    normalizedReturnUrl &&
    (normalizedReturnUrl !== normalizedReturnUrl.trim() ||
      !isAllowedAppReturnUrl(normalizedReturnUrl))
  ) {
    return false;
  }

  try {
    const expected = crypto
      .createHmac("sha256", getCheckoutSigningSecret())
      .update(`checkout:${orderId}:${expRaw}:${normalizedReturnUrl}`)
      .digest("hex");
    return timingSafeEqualHex(expected, sigRaw);
  } catch {
    return false;
  }
}

export function formatPaiseToRupees(amountPaise: number): string {
  const rupees = Math.floor(amountPaise / 100);
  const paise = amountPaise % 100;
  return `${rupees}.${String(paise).padStart(2, "0")}`;
}

export async function createRazorpayOrder(params: {
  amountPaise: number;
  receipt: string;
  notes?: Record<string, string>;
}): Promise<RazorpayOrderResponse> {
  const { keyId, keySecret } = getRazorpayServerConfig();
  const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString("base64");

  const response = await fetch(RAZORPAY_ORDERS_URL, {
    method: "POST",
    headers: {
      Authorization: `Basic ${authHeader}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount: params.amountPaise,
      currency: "INR",
      receipt: params.receipt,
      notes: params.notes,
    }),
    signal: AbortSignal.timeout(RAZORPAY_TIMEOUT_MS),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => "");
    throw new RazorpayApiError(
      response.status,
      `Razorpay order creation failed (${response.status}): ${errorText.slice(0, 200)}`
    );
  }

  const data = (await response.json()) as Partial<RazorpayOrderResponse>;
  if (!data.id || typeof data.amount !== "number" || !data.currency) {
    throw new RazorpayApiError(502, "Unexpected response from Razorpay Orders API");
  }

  return data as RazorpayOrderResponse;
}

export interface CreditWalletFromRazorpayInput {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  expectedUserId?: string;
  expectedAmountPaise?: number;
  expectedCurrency?: string;
  paymentMethod?: string | null;
}

export interface CreditWalletFromRazorpayResult {
  walletBalance: string;
  alreadyProcessed: boolean;
  userId: string;
  amountPaise: number;
}

/**
 * Shared atomic, idempotent wallet top-up helper used by both
 * client verify and Razorpay webhook routes.
 */
export async function creditWalletFromRazorpay(
  input: CreditWalletFromRazorpayInput
): Promise<CreditWalletFromRazorpayResult> {
  return db.transaction(async (tx) => {
    const [intent] = await tx
      .select({
        id: paymentIntents.id,
        userId: paymentIntents.userId,
        amountPaise: paymentIntents.amountPaise,
        currency: paymentIntents.currency,
        status: paymentIntents.status,
        paymentMethod: paymentIntents.paymentMethod,
      })
      .from(paymentIntents)
      .where(eq(paymentIntents.razorpayOrderId, input.razorpayOrderId))
      .for("update");

    if (!intent) {
      throw new PaymentIntentError(404, "Payment order not found");
    }

    if (input.expectedUserId && intent.userId !== input.expectedUserId) {
      throw new PaymentIntentError(
        403,
        "Forbidden: payment order belongs to another account"
      );
    }

    if (
      input.expectedAmountPaise !== undefined &&
      input.expectedAmountPaise !== intent.amountPaise
    ) {
      throw new PaymentIntentError(400, "Payment amount mismatch");
    }

    if (
      input.expectedCurrency !== undefined &&
      (input.expectedCurrency.toUpperCase() !== "INR" ||
        intent.currency.toUpperCase() !== "INR")
    ) {
      throw new PaymentIntentError(400, "Payment currency mismatch");
    }

    const [targetUser] = await tx
      .select({
        id: users.id,
        walletBalance: users.walletBalance,
      })
      .from(users)
      .where(eq(users.id, intent.userId))
      .for("update");

    if (!targetUser) {
      throw new PaymentIntentError(404, "Account not found");
    }

    const amountRupees = formatPaiseToRupees(intent.amountPaise);
    const idempotencyKey = `razorpay_payment:${input.razorpayPaymentId}`;

    const [insertedTx] = await tx
      .insert(walletTransactions)
      .values({
        userId: targetUser.id,
        type: "credit_razorpay",
        amount: amountRupees,
        idempotencyKey,
        paymentRef: input.razorpayPaymentId,
        note: `Razorpay wallet top-up (${input.razorpayOrderId})`,
      })
      .onConflictDoNothing()
      .returning({ id: walletTransactions.id });

    if (!insertedTx) {
      if (intent.status !== "captured" || (!intent.paymentMethod && input.paymentMethod)) {
        await tx
          .update(paymentIntents)
          .set({
            status: "captured",
            razorpayPaymentId: input.razorpayPaymentId,
            paymentMethod: input.paymentMethod ?? intent.paymentMethod,
            updatedAt: new Date(),
          })
          .where(eq(paymentIntents.id, intent.id));
      }

      return {
        walletBalance: targetUser.walletBalance,
        alreadyProcessed: true,
        userId: targetUser.id,
        amountPaise: intent.amountPaise,
      };
    }

    const [updatedUser] = await tx
      .update(users)
      .set({
        walletBalance: sql`${users.walletBalance} + ${amountRupees}`,
      })
      .where(eq(users.id, targetUser.id))
      .returning({ walletBalance: users.walletBalance });

    await tx
      .update(paymentIntents)
      .set({
        status: "captured",
        razorpayPaymentId: input.razorpayPaymentId,
        paymentMethod: input.paymentMethod ?? intent.paymentMethod,
        updatedAt: new Date(),
      })
      .where(eq(paymentIntents.id, intent.id));

    return {
      walletBalance: updatedUser?.walletBalance ?? targetUser.walletBalance,
      alreadyProcessed: false,
      userId: targetUser.id,
      amountPaise: intent.amountPaise,
    };
  });
}
