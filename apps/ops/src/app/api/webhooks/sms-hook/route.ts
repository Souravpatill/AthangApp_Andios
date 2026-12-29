import crypto from "node:crypto";
import { NextResponse } from "next/server";

const MSG91_FLOW_URL = "https://control.msg91.com/api/v5/flow/";
const MSG91_TIMEOUT_MS = 10_000;
const TIMESTAMP_TOLERANCE_SECONDS = 300; // ±5 minutes

interface SupabaseSmsHookPayload {
  user?: {
    id?: string;
    phone?: string;
  };
  sms?: {
    otp?: string;
  };
}

function hookError(httpCode: number, message: string): NextResponse {
  return NextResponse.json(
    {
      error: {
        http_code: httpCode,
        message,
      },
    },
    { status: httpCode }
  );
}

function decodeStandardWebhookSecret(secretRaw: string): Buffer | null {
  let cleaned = secretRaw.trim();
  if (!cleaned) return null;

  if (cleaned.startsWith("v1,")) {
    cleaned = cleaned.slice(3);
  }
  if (cleaned.startsWith("whsec_")) {
    cleaned = cleaned.slice(6);
  }
  if (!cleaned) return null;

  const keyBytes = Buffer.from(cleaned, "base64");
  return keyBytes.length > 0 ? keyBytes : null;
}

function verifyStandardWebhookSignature(params: {
  secretRaw: string;
  webhookId: string;
  webhookTimestamp: string;
  webhookSignatureHeader: string;
  rawBody: string;
  nowSeconds?: number;
}): { ok: boolean; reason?: string } {
  const keyBytes = decodeStandardWebhookSecret(params.secretRaw);
  if (!keyBytes) {
    return { ok: false, reason: "Invalid webhook secret format" };
  }

  if (!/^\d+$/.test(params.webhookTimestamp.trim())) {
    return { ok: false, reason: "Invalid webhook timestamp" };
  }

  const tsSeconds = Number(params.webhookTimestamp.trim());
  const nowSeconds = params.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (
    !Number.isSafeInteger(tsSeconds) ||
    Math.abs(nowSeconds - tsSeconds) > TIMESTAMP_TOLERANCE_SECONDS
  ) {
    return { ok: false, reason: "Webhook timestamp outside tolerance window" };
  }

  const signedContent = `${params.webhookId}.${params.webhookTimestamp.trim()}.${params.rawBody}`;
  const expectedBase64 = crypto
    .createHmac("sha256", keyBytes)
    .update(signedContent)
    .digest("base64");
  const expectedBuf = Buffer.from(expectedBase64, "utf8");

  const entries = params.webhookSignatureHeader.trim().split(/\s+/);
  for (const entry of entries) {
    if (!entry.startsWith("v1,")) continue;
    const candidateBase64 = entry.slice(3);
    if (!candidateBase64) continue;
    const candidateBuf = Buffer.from(candidateBase64, "utf8");
    if (
      candidateBuf.length === expectedBuf.length &&
      crypto.timingSafeEqual(expectedBuf, candidateBuf)
    ) {
      return { ok: true };
    }
  }

  return { ok: false, reason: "Invalid webhook signature" };
}

export async function POST(request: Request) {
  const secretRaw = process.env.SUPABASE_SMS_HOOK_SECRET?.trim();
  if (!secretRaw) {
    return hookError(500, "SUPABASE_SMS_HOOK_SECRET is not configured");
  }

  const webhookId = request.headers.get("webhook-id")?.trim();
  const webhookTimestamp = request.headers.get("webhook-timestamp")?.trim();
  const webhookSignatureHeader = request.headers
    .get("webhook-signature")
    ?.trim();

  if (!webhookId || !webhookTimestamp || !webhookSignatureHeader) {
    return hookError(401, "Missing webhook signature headers");
  }

  const rawBody = await request.text();
  const verification = verifyStandardWebhookSignature({
    secretRaw,
    webhookId,
    webhookTimestamp,
    webhookSignatureHeader,
    rawBody,
  });

  if (!verification.ok) {
    return hookError(401, verification.reason ?? "Invalid webhook signature");
  }

  let payload: SupabaseSmsHookPayload;
  try {
    payload = JSON.parse(rawBody) as SupabaseSmsHookPayload;
  } catch {
    return hookError(400, "Invalid JSON payload");
  }

  const rawPhone = payload.user?.phone?.trim();
  const otp = payload.sms?.otp?.trim();

  if (!rawPhone || !otp) {
    return hookError(400, "Missing phone or OTP in SMS hook payload");
  }

  const msg91AuthKey = process.env.MSG91_AUTH_KEY?.trim();
  const msg91TemplateId = process.env.MSG91_TEMPLATE_ID?.trim();

  if (!msg91AuthKey || !msg91TemplateId) {
    const allowNoop =
      process.env.NODE_ENV !== "production" ||
      process.env.SMS_HOOK_ALLOW_NOOP === "true";

    if (!allowNoop) {
      return hookError(
        500,
        "MSG91_AUTH_KEY and MSG91_TEMPLATE_ID must be configured in production"
      );
    }

    console.info(
      `SMS hook pre-DLT no-op (phone ending ***${rawPhone.slice(-4)})`
    );
    return NextResponse.json({}, { status: 200 });
  }

  const mobileDigits = rawPhone.replace(/^\+/, "");

  try {
    const msg91Res = await fetch(MSG91_FLOW_URL, {
      method: "POST",
      headers: {
        authkey: msg91AuthKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        template_id: msg91TemplateId,
        recipients: [
          {
            mobiles: mobileDigits,
            var1: otp,
            otp,
          },
        ],
      }),
      signal: AbortSignal.timeout(MSG91_TIMEOUT_MS),
    });

    if (!msg91Res.ok) {
      const errText = await msg91Res.text().catch(() => "");
      console.error(
        "MSG91 SMS delivery failed:",
        msg91Res.status,
        errText.slice(0, 200)
      );
      return hookError(502, "Failed to send OTP SMS via MSG91");
    }

    return NextResponse.json({}, { status: 200 });
  } catch (error) {
    console.error("MSG91 SMS request error:", error);
    return hookError(502, "Failed to reach MSG91 SMS gateway");
  }
}
