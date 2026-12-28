import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db, subscriptionOverrides, subscriptions } from "@athang/db";
import {
  getEarliestEditableDateIST,
  isDateEditableIST,
  subscriptionOverrideSchema,
  uuidSchema,
} from "@athang/shared";
import { authErrorResponse, requireAuth } from "@/lib/auth";
import { handleCorsOptions, withCors } from "@/lib/cors";

type RouteContext = { params: Promise<{ id: string }> };

export function OPTIONS(request: Request) {
  return handleCorsOptions(request);
}

export async function PUT(request: Request, context: RouteContext) {
  try {
    const { dbUser } = await requireAuth(request);
    const { id } = await context.params;

    const idCheck = uuidSchema.safeParse(id);
    if (!idCheck.success) {
      return withCors(
        request,
        NextResponse.json({ error: "Invalid subscription ID" }, { status: 400 })
      );
    }

    const [existing] = await db
      .select()
      .from(subscriptions)
      .where(
        and(eq(subscriptions.id, idCheck.data), eq(subscriptions.userId, dbUser.id))
      )
      .limit(1);

    if (!existing) {
      return withCors(
        request,
        NextResponse.json({ error: "Subscription not found" }, { status: 404 })
      );
    }

    if (existing.status === "cancelled") {
      return withCors(
        request,
        NextResponse.json(
          { error: "Cannot override a cancelled subscription" },
          { status: 409 }
        )
      );
    }

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return withCors(
        request,
        NextResponse.json({ error: "Invalid JSON body" }, { status: 400 })
      );
    }

    const parsed = subscriptionOverrideSchema.safeParse(rawBody);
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

    const { deliveryDate, overrideQuantity } = parsed.data;
    const now = new Date();
    const earliestEditableDate = getEarliestEditableDateIST(now);

    if (!isDateEditableIST(deliveryDate, now)) {
      return withCors(
        request,
        NextResponse.json(
          {
            error: `10:00 PM IST cutoff has passed for ${deliveryDate}. Earliest editable date is ${earliestEditableDate}.`,
          },
          { status: 409 }
        )
      );
    }

    const [override] = await db
      .insert(subscriptionOverrides)
      .values({
        subscriptionId: existing.id,
        deliveryDate,
        overrideQuantity,
      })
      .onConflictDoUpdate({
        target: [
          subscriptionOverrides.subscriptionId,
          subscriptionOverrides.deliveryDate,
        ],
        set: { overrideQuantity },
      })
      .returning();

    return withCors(request, NextResponse.json({ override }));
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return withCors(request, authRes);
    console.error("PUT /api/subscriptions/[id]/override error:", error);
    return withCors(
      request,
      NextResponse.json({ error: "Internal server error" }, { status: 500 })
    );
  }
}
