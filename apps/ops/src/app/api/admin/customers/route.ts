import { NextResponse } from "next/server";
import {
  addresses,
  and,
  asc,
  db,
  deliveryZones,
  eq,
  ilike,
  inArray,
  ne,
  or,
  products,
  subscriptions,
  users,
} from "@athang/db";
import { authErrorResponse, requireAdmin } from "@/lib/auth";
import { handleCorsOptions, withCors } from "@/lib/cors";

export function OPTIONS(request: Request) {
  return handleCorsOptions(request);
}

function escapeLikePattern(input: string): string {
  return input.replace(/[\\%_]/g, "\\$&");
}

export async function GET(request: Request) {
  try {
    await requireAdmin(request);

    const { searchParams } = new URL(request.url);
    const rawQuery = (searchParams.get("q") ?? "").trim();

    const conditions = [eq(users.role, "customer")];
    if (rawQuery.length > 0) {
      const pattern = `%${escapeLikePattern(rawQuery)}%`;
      const searchCond = or(
        ilike(users.name, pattern),
        ilike(users.email, pattern),
        ilike(users.phone, pattern)
      );
      if (searchCond) {
        conditions.push(searchCond);
      }
    }

    const customerRows = await db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        phone: users.phone,
        role: users.role,
        walletBalance: users.walletBalance,
        isActive: users.isActive,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(and(...conditions))
      .orderBy(asc(users.name))
      .limit(100);

    const userIds = customerRows.map((u) => u.id);

    const [addressRows, subscriptionRows] =
      userIds.length > 0
        ? await Promise.all([
            db
              .select({
                userId: addresses.userId,
                societyName: addresses.societyName,
                wing: addresses.wing,
                flatNo: addresses.flatNo,
                zoneName: deliveryZones.name,
                pincode: deliveryZones.pincode,
              })
              .from(addresses)
              .innerJoin(deliveryZones, eq(addresses.zoneId, deliveryZones.id))
              .where(
                and(
                  inArray(addresses.userId, userIds),
                  eq(addresses.isDefault, true)
                )
              ),
            db
              .select({
                userId: subscriptions.userId,
                quantity: subscriptions.quantity,
                frequency: subscriptions.frequency,
                status: subscriptions.status,
                productName: products.name,
                unitLabel: products.unitLabel,
              })
              .from(subscriptions)
              .innerJoin(products, eq(subscriptions.productId, products.id))
              .where(
                and(
                  inArray(subscriptions.userId, userIds),
                  ne(subscriptions.status, "cancelled")
                )
              ),
          ])
        : [[], []];

    const addressByUser = new Map<string, (typeof addressRows)[number]>();
    for (const addr of addressRows) {
      if (!addressByUser.has(addr.userId)) {
        addressByUser.set(addr.userId, addr);
      }
    }

    const plansByUser = new Map<string, (typeof subscriptionRows)[number][]>();
    for (const sub of subscriptionRows) {
      const list = plansByUser.get(sub.userId) ?? [];
      list.push(sub);
      plansByUser.set(sub.userId, list);
    }

    const customers = customerRows.map((u) => ({
      ...u,
      defaultAddress: addressByUser.get(u.id) ?? null,
      activePlans: plansByUser.get(u.id) ?? [],
    }));

    return withCors(request, NextResponse.json({ customers }));
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return withCors(request, authRes);
    console.error("GET /api/admin/customers error:", error);
    return withCors(
      request,
      NextResponse.json({ error: "Internal server error" }, { status: 500 })
    );
  }
}
