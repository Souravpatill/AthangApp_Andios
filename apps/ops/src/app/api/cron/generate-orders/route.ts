import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { generateOrdersSchema, getTomorrowIST } from "@athang/shared";
import { generateOrdersForDate } from "@/lib/order-generator";

function verifyCronSecret(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;

  const authHeader = request.headers.get("authorization");
  if (!authHeader) return false;

  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  const token = match?.[1]?.trim();
  if (!token) return false;

  const expectedHash = crypto.createHash("sha256").update(secret, "utf8").digest();
  const actualHash = crypto.createHash("sha256").update(token, "utf8").digest();
  return crypto.timingSafeEqual(expectedHash, actualHash);
}

export async function POST(request: Request) {
  if (!verifyCronSecret(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let rawBody: unknown = {};
  try {
    const text = await request.text();
    if (text.trim().length > 0) {
      rawBody = JSON.parse(text);
    }
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = generateOrdersSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Validation failed",
        issues: parsed.error.flatten().fieldErrors,
      },
      { status: 400 }
    );
  }

  try {
    const targetDate = parsed.data.date ?? getTomorrowIST();
    const summary = await generateOrdersForDate(targetDate);
    return NextResponse.json({ summary });
  } catch (error) {
    console.error("POST /api/cron/generate-orders error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
