import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db, subscriptions } from "@athang/db";
import {
  getEarliestEditableDateIST,
  updateSubscriptionSchema,
  uuidSchema,
} from "@athang/shared";
import { authErrorResponse, requireAuth } from "@/lib/auth";
import { handleCorsOptions, withCors } from "@/lib/cors";

type RouteContext = { params: Promise<{ id: string }> };

export function OPTIONS(request: Request) {
  return handleCorsOptions(request);
}

export async function PATCH(request: Request, context: RouteContext) {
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
          { error: "Cancelled subscriptions cannot be modified" },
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

    const parsed = updateSubscriptionSchema.safeParse(rawBody);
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

    const data = parsed.data;
    const mergedFrequency = data.frequency ?? existing.frequency;
    const mergedCustomDays =
      data.customDays !== undefined ? data.customDays : existing.customDays;

    if (
      mergedFrequency === "custom" &&
      (!mergedCustomDays || mergedCustomDays.length === 0)
    ) {
      return withCors(
        request,
        NextResponse.json(
          { error: "Select at least one day for a custom delivery schedule" },
          { status: 400 }
        )
      );
    }

    const mergedPauseFrom =
      data.pauseFrom !== undefined ? data.pauseFrom : existing.pauseFrom;
    const mergedPauseTo =
      data.pauseTo !== undefined ? data.pauseTo : existing.pauseTo;

    if (
      (mergedPauseFrom !== null && mergedPauseTo === null) ||
      (mergedPauseFrom === null && mergedPauseTo !== null)
    ) {
      return withCors(
        request,
        NextResponse.json(
          { error: "Both pauseFrom and pauseTo must be set together" },
          { status: 400 }
        )
      );
    }

    if (mergedPauseFrom && mergedPauseTo && mergedPauseFrom > mergedPauseTo) {
      return withCors(
        request,
        NextResponse.json(
          { error: "pauseTo must be on or after pauseFrom" },
          { status: 400 }
        )
      );
    }

    const earliestEditableDate = getEarliestEditableDateIST(new Date());

    if (
      data.pauseFrom !== undefined &&
      data.pauseFrom !== null &&
      data.pauseFrom !== existing.pauseFrom &&
      data.pauseFrom < earliestEditableDate
    ) {
      return withCors(
        request,
        NextResponse.json(
          {
            error: `10:00 PM IST cutoff applies. Vacation pause cannot start before ${earliestEditableDate}.`,
          },
          { status: 409 }
        )
      );
    }

    if (
      data.pauseTo !== undefined &&
      data.pauseTo !== null &&
      data.pauseTo !== existing.pauseTo &&
      data.pauseTo < earliestEditableDate
    ) {
      return withCors(
        request,
        NextResponse.json(
          {
            error: `10:00 PM IST cutoff applies. Vacation pause cannot end before ${earliestEditableDate}.`,
          },
          { status: 409 }
        )
      );
    }

    if (
      data.pauseFrom === null &&
      existing.pauseFrom !== null &&
      existing.pauseFrom < earliestEditableDate
    ) {
      return withCors(
        request,
        NextResponse.json(
          {
            error: `10:00 PM IST cutoff applies. Active mid-vacation pause cannot be cleared retroactively; end it on or after ${earliestEditableDate}.`,
          },
          { status: 409 }
        )
      );
    }

    const nextCustomDays =
      mergedFrequency === "custom" ? (mergedCustomDays ?? []) : null;

    const [updated] = await db
      .update(subscriptions)
      .set({
        quantity: data.quantity ?? existing.quantity,
        frequency: mergedFrequency,
        customDays: nextCustomDays,
        status: data.status ?? existing.status,
        pauseFrom: mergedPauseFrom,
        pauseTo: mergedPauseTo,
      })
      .where(
        and(eq(subscriptions.id, existing.id), eq(subscriptions.userId, dbUser.id))
      )
      .returning();

    return withCors(request, NextResponse.json({ subscription: updated }));
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return withCors(request, authRes);
    console.error("PATCH /api/subscriptions/[id] error:", error);
    return withCors(
      request,
      NextResponse.json({ error: "Internal server error" }, { status: 500 })
    );
  }
}

export async function DELETE(request: Request, context: RouteContext) {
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
      return withCors(request, NextResponse.json({ subscription: existing }));
    }

    const [cancelled] = await db
      .update(subscriptions)
      .set({ status: "cancelled" })
      .where(
        and(eq(subscriptions.id, existing.id), eq(subscriptions.userId, dbUser.id))
      )
      .returning();

    return withCors(request, NextResponse.json({ subscription: cancelled }));
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return withCors(request, authRes);
    console.error("DELETE /api/subscriptions/[id] error:", error);
    return withCors(
      request,
      NextResponse.json({ error: "Internal server error" }, { status: 500 })
    );
  }
}
