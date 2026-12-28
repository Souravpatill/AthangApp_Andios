import { NextResponse } from "next/server";
import { db, eq, orders, sql, users, walletTransactions } from "@athang/db";
import { updateOrderStatusSchema, uuidSchema } from "@athang/shared";
import { authErrorResponse, requireAdmin } from "@/lib/auth";
import { handleCorsOptions, withCors } from "@/lib/cors";

type RouteContext = { params: Promise<{ id: string }> };

class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotFoundError";
  }
}

class ConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConflictError";
  }
}

export function OPTIONS(request: Request) {
  return handleCorsOptions(request);
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    await requireAdmin(request);
    const { id } = await context.params;

    const idCheck = uuidSchema.safeParse(id);
    if (!idCheck.success) {
      return withCors(
        request,
        NextResponse.json({ error: "Invalid order ID" }, { status: 400 })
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

    const parsed = updateOrderStatusSchema.safeParse(rawBody);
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

    const { status: targetStatus, failureReason, proofImageUrl } = parsed.data;

    const updatedOrder = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(orders)
        .where(eq(orders.id, idCheck.data))
        .for("update");

      if (!existing) {
        throw new NotFoundError("Order not found");
      }

      if (existing.status === "delivered") {
        if (targetStatus === "delivered") {
          if (proofImageUrl && !existing.proofImageUrl) {
            const [updated] = await tx
              .update(orders)
              .set({ proofImageUrl })
              .where(eq(orders.id, existing.id))
              .returning();
            return updated;
          }
          return existing;
        }
        throw new ConflictError(
          "Delivered orders cannot be marked not delivered without an explicit refund reversal"
        );
      }

      if (targetStatus === "delivered") {
        const [updated] = await tx
          .update(orders)
          .set({
            status: "delivered",
            deliveredAt: new Date(),
            failureReason: null,
            proofImageUrl: proofImageUrl ?? existing.proofImageUrl,
          })
          .where(eq(orders.id, existing.id))
          .returning();

        const idempotencyKey = `delivery_debit:${existing.id}`;
        const [insertedTx] = await tx
          .insert(walletTransactions)
          .values({
            userId: existing.userId,
            orderId: existing.id,
            type: "debit_delivery",
            amount: existing.totalAmount,
            idempotencyKey,
            note: `Morning delivery ${existing.deliveryDate}`,
          })
          .onConflictDoNothing()
          .returning({ id: walletTransactions.id });

        if (insertedTx) {
          await tx
            .update(users)
            .set({
              walletBalance: sql`${users.walletBalance} - ${existing.totalAmount}`,
            })
            .where(eq(users.id, existing.userId));
        }

        return updated;
      }

      const [updated] = await tx
        .update(orders)
        .set({
          status: "not_delivered",
          failureReason: failureReason ?? null,
          proofImageUrl: proofImageUrl ?? existing.proofImageUrl,
          deliveredAt: null,
        })
        .where(eq(orders.id, existing.id))
        .returning();

      return updated;
    });

    return withCors(request, NextResponse.json({ order: updatedOrder }));
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return withCors(request, authRes);

    if (error instanceof NotFoundError) {
      return withCors(
        request,
        NextResponse.json({ error: error.message }, { status: 404 })
      );
    }

    if (error instanceof ConflictError) {
      return withCors(
        request,
        NextResponse.json({ error: error.message }, { status: 409 })
      );
    }

    console.error("PATCH /api/admin/orders/[id]/status error:", error);
    return withCors(
      request,
      NextResponse.json({ error: "Internal server error" }, { status: 500 })
    );
  }
}
