import crypto from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as smsHookPost } from "@/app/api/webhooks/sms-hook/route";

const KEY_BYTES = crypto.randomBytes(32);
const HOOK_SECRET = `v1,whsec_${KEY_BYTES.toString("base64")}`;

function signStandardWebhook(params: {
  webhookId: string;
  timestamp: string;
  rawBody: string;
  keyBytes?: Buffer;
}): string {
  const signedContent = `${params.webhookId}.${params.timestamp}.${params.rawBody}`;
  const sig = crypto
    .createHmac("sha256", params.keyBytes ?? KEY_BYTES)
    .update(signedContent)
    .digest("base64");
  return `v1,${sig}`;
}

describe("POST /api/webhooks/sms-hook", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv };
    process.env.SUPABASE_SMS_HOOK_SECRET = HOOK_SECRET;
    delete process.env.MSG91_AUTH_KEY;
    delete process.env.MSG91_TEMPLATE_ID;
    delete process.env.SMS_HOOK_ALLOW_NOOP;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.unstubAllGlobals();
  });

  it("fails closed with 500 when SUPABASE_SMS_HOOK_SECRET is missing", async () => {
    delete process.env.SUPABASE_SMS_HOOK_SECRET;

    const req = new Request("http://localhost:3000/api/webhooks/sms-hook", {
      method: "POST",
      body: JSON.stringify({ user: { phone: "+919876543210" }, sms: { otp: "123456" } }),
    });

    const res = await smsHookPost(req);
    expect(res.status).toBe(500);
  });

  it("returns 401 when signature headers are missing, tampered, or expired", async () => {
    const rawBody = JSON.stringify({
      user: { id: "u1", phone: "+919876543210" },
      sms: { otp: "654321" },
    });
    const nowSec = Math.floor(Date.now() / 1000);
    const webhookId = "msg_001";

    // Missing headers
    const missingRes = await smsHookPost(
      new Request("http://localhost:3000/api/webhooks/sms-hook", {
        method: "POST",
        body: rawBody,
      })
    );
    expect(missingRes.status).toBe(401);

    // Tampered body
    const validSig = signStandardWebhook({
      webhookId,
      timestamp: String(nowSec),
      rawBody,
    });
    const tamperedRes = await smsHookPost(
      new Request("http://localhost:3000/api/webhooks/sms-hook", {
        method: "POST",
        headers: {
          "webhook-id": webhookId,
          "webhook-timestamp": String(nowSec),
          "webhook-signature": validSig,
        },
        body: rawBody.replace("654321", "000000"),
      })
    );
    expect(tamperedRes.status).toBe(401);

    // Expired timestamp (> 5 min ago)
    const oldTs = String(nowSec - 600);
    const expiredSig = signStandardWebhook({
      webhookId,
      timestamp: oldTs,
      rawBody,
    });
    const expiredRes = await smsHookPost(
      new Request("http://localhost:3000/api/webhooks/sms-hook", {
        method: "POST",
        headers: {
          "webhook-id": webhookId,
          "webhook-timestamp": oldTs,
          "webhook-signature": expiredSig,
        },
        body: rawBody,
      })
    );
    expect(expiredRes.status).toBe(401);
  });

  it("accepts multi-signature rotation header and returns 200 {} no-op in non-production when MSG91 is unset", async () => {
    vi.stubEnv("NODE_ENV", "test");
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    const rawBody = JSON.stringify({
      user: { id: "u1", phone: "+919876543210" },
      sms: { otp: "123456" },
    });
    const nowSec = String(Math.floor(Date.now() / 1000));
    const webhookId = "msg_rotate_1";
    const oldSig = signStandardWebhook({
      webhookId,
      timestamp: nowSec,
      rawBody,
      keyBytes: crypto.randomBytes(32),
    });
    const validSig = signStandardWebhook({
      webhookId,
      timestamp: nowSec,
      rawBody,
    });

    const res = await smsHookPost(
      new Request("http://localhost:3000/api/webhooks/sms-hook", {
        method: "POST",
        headers: {
          "webhook-id": webhookId,
          "webhook-timestamp": nowSec,
          "webhook-signature": `${oldSig} ${validSig}`,
        },
        body: rawBody,
      })
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({});
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("returns 500 in production when MSG91 keys are unset", async () => {
    vi.stubEnv("NODE_ENV", "production");

    const rawBody = JSON.stringify({
      user: { id: "u1", phone: "+919876543210" },
      sms: { otp: "123456" },
    });
    const nowSec = String(Math.floor(Date.now() / 1000));
    const webhookId = "msg_prod_1";
    const sig = signStandardWebhook({
      webhookId,
      timestamp: nowSec,
      rawBody,
    });

    const res = await smsHookPost(
      new Request("http://localhost:3000/api/webhooks/sms-hook", {
        method: "POST",
        headers: {
          "webhook-id": webhookId,
          "webhook-timestamp": nowSec,
          "webhook-signature": sig,
        },
        body: rawBody,
      })
    );

    expect(res.status).toBe(500);
  });

  it("strips leading + and forwards exact OTP to MSG91 when credentials are configured", async () => {
    process.env.MSG91_AUTH_KEY = "msg91_test_auth_key";
    process.env.MSG91_TEMPLATE_ID = "tmpl_athang_otp";

    const fetchSpy = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ type: "success" }), { status: 200 })
    );
    vi.stubGlobal("fetch", fetchSpy);

    const rawBody = JSON.stringify({
      user: { id: "u1", phone: "+919876543210" },
      sms: { otp: "894512" },
    });
    const nowSec = String(Math.floor(Date.now() / 1000));
    const webhookId = "msg_live_1";
    const sig = signStandardWebhook({
      webhookId,
      timestamp: nowSec,
      rawBody,
    });

    const res = await smsHookPost(
      new Request("http://localhost:3000/api/webhooks/sms-hook", {
        method: "POST",
        headers: {
          "webhook-id": webhookId,
          "webhook-timestamp": nowSec,
          "webhook-signature": sig,
        },
        body: rawBody,
      })
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({});
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    const [url, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://control.msg91.com/api/v5/flow/");
    const sentBody = JSON.parse(init.body as string);
    expect(sentBody).toEqual({
      template_id: "tmpl_athang_otp",
      recipients: [
        {
          mobiles: "919876543210",
          var1: "894512",
          otp: "894512",
        },
      ],
    });
  });
});
