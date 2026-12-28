import { NextResponse } from "next/server";
import { db, eq, sql, users, walletTransactions } from "@athang/db";
import { manualLedgerCreditSchema } from "@athang/shared";
import { authErrorResponse, requireAdmin } from "@/lib/auth";
import { handleCorsOptions, withCors } from "@/lib/cors";

class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotFoundError";
  }
}

export function OPTIONS(request: Request) {
  return handleCorsOptions(request);
}

export async function POST(request: Request) {
  try {
    await requireAdmin(request);

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return withCors(
        request,
        NextResponse.json({ error: "Invalid JSON body" }, { status: 400 })
      );
    }

    const parsed = manualLedgerCreditSchema.safeParse(rawBody);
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

    const { userId, amount, idempotencyKey, paymentRef, note } = parsed.data;

    const result = await db.transaction(async (tx) => {
      const [targetUser] = await tx
        .select({
          id: users.id,
          walletBalance: users.walletBalance,
        })
        .from(users)
        .where(eq(users.id, userId))
        .for("update");

      if (!targetUser) {
        throw new NotFoundError("Customer not found");
      }

      const [insertedTx] = await tx
        .insert(walletTransactions)
        .values({
          userId: targetUser.id,
          type: "credit_manual",
          amount,
          idempotencyKey,
          paymentRef: paymentRef || null,
          note: note || null,
        })
        .onConflictDoNothing()
        .returning();

      if (!insertedTx) {
        const [existingTx] = await tx
          .select()
          .from(walletTransactions)
          .where(eq(walletTransactions.idempotencyKey, idempotencyKey))
          .limit(1);

        return {
          transaction: existingTx ?? null,
          walletBalance: targetUser.walletBalance,
          alreadyProcessed: true,
        };
      }

      const [updatedUser] = await tx
        .update(users)
        .set({
          walletBalance: sql`${users.walletBalance} + ${amount}`,
        })
        .where(eq(users.id, targetUser.id))
        .returning({ walletBalance: users.walletBalance });

      return {
        transaction: insertedTx,
        walletBalance: updatedUser?.walletBalance ?? targetUser.walletBalance,
        alreadyProcessed: false,
      };
    });

    return withCors(request, NextResponse.json(result));
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return withCors(request, authRes);

    if (error instanceof NotFoundError) {
      return withCors(
        request,
        NextResponse.json({ error: error.message }, { status: 404 })
      );
    }

    console.error("POST /api/admin/ledger/credit error:", error);
    return withCors(
      request,
      NextResponse.json({ error: "Internal server error" }, { status: 500 })
    );
  }
}
