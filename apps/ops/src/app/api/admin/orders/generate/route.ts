import { NextResponse } from "next/server";
import { generateOrdersSchema, getTomorrowIST } from "@athang/shared";
import { authErrorResponse, requireAdmin } from "@/lib/auth";
import { handleCorsOptions, withCors } from "@/lib/cors";
import { generateOrdersForDate } from "@/lib/order-generator";

export function OPTIONS(request: Request) {
  return handleCorsOptions(request);
}

export async function POST(request: Request) {
  try {
    await requireAdmin(request);

    let rawBody: unknown = {};
    try {
      const text = await request.text();
      if (text.trim().length > 0) {
        rawBody = JSON.parse(text);
      }
    } catch {
      return withCors(
        request,
        NextResponse.json({ error: "Invalid JSON body" }, { status: 400 })
      );
    }

    const parsed = generateOrdersSchema.safeParse(rawBody);
    if (!parsed.success) {
      return withCors(
        request,
        NextResponse.json(
          {
            error: "Validation failed",
            issues: parsed.error.flatten().fieldErrors,
          },
          { status: 400 }
        )
      );
    }

    const targetDate = parsed.data.date ?? getTomorrowIST();
    const summary = await generateOrdersForDate(targetDate);

    return withCors(request, NextResponse.json({ summary }));
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return withCors(request, authRes);
    console.error("POST /api/admin/orders/generate error:", error);
    return withCors(
      request,
      NextResponse.json({ error: "Internal server error" }, { status: 500 })
    );
  }
}
