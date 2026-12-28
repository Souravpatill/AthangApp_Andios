import { NextResponse } from "next/server";
import { db, desc, eq, walletTransactions } from "@athang/db";
import { authErrorResponse, requireAuth } from "@/lib/auth";
import { handleCorsOptions, withCors } from "@/lib/cors";

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;

export function OPTIONS(request: Request) {
  return handleCorsOptions(request);
}

export async function GET(request: Request) {
  try {
    const { dbUser } = await requireAuth(request);

    const { searchParams } = new URL(request.url);
    const rawLimit = Number(searchParams.get("limit"));
    const limit =
      Number.isInteger(rawLimit) && rawLimit > 0
        ? Math.min(rawLimit, MAX_LIMIT)
        : DEFAULT_LIMIT;

    // Strictly scoped to authenticated dbUser.id; any userId query param is ignored.
    const transactions = await db
      .select({
        id: walletTransactions.id,
        orderId: walletTransactions.orderId,
        type: walletTransactions.type,
        amount: walletTransactions.amount,
        paymentRef: walletTransactions.paymentRef,
        note: walletTransactions.note,
        createdAt: walletTransactions.createdAt,
      })
      .from(walletTransactions)
      .where(eq(walletTransactions.userId, dbUser.id))
      .orderBy(desc(walletTransactions.createdAt))
      .limit(limit);

    return withCors(
      request,
      NextResponse.json({
        walletBalance: dbUser.walletBalance,
        transactions,
      })
    );
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return withCors(request, authRes);
    console.error("GET /api/me/transactions error:", error);
    return withCors(
      request,
      NextResponse.json({ error: "Internal server error" }, { status: 500 })
    );
  }
}
