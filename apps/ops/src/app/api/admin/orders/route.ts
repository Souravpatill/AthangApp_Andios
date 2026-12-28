import { NextResponse } from "next/server";
import { eq, inArray } from "drizzle-orm";
import {
  addresses,
  db,
  deliveryZones,
  orderItems,
  orders,
  products,
  users,
} from "@athang/db";
import { dateStringSchema, getTodayIST } from "@athang/shared";
import { authErrorResponse, requireAdmin } from "@/lib/auth";
import { handleCorsOptions, withCors } from "@/lib/cors";

export function OPTIONS(request: Request) {
  return handleCorsOptions(request);
}

function naturalCompare(a: string | null | undefined, b: string | null | undefined): number {
  return (a ?? "").localeCompare(b ?? "", undefined, {
    numeric: true,
    sensitivity: "base",
  });
}

export async function GET(request: Request) {
  try {
    await requireAdmin(request);

    const { searchParams } = new URL(request.url);
    const rawDate = searchParams.get("date") ?? getTodayIST();

    const parsedDate = dateStringSchema.safeParse(rawDate);
    if (!parsedDate.success) {
      return withCors(
        request,
        NextResponse.json(
          { error: parsedDate.error.issues[0]?.message ?? "Invalid date" },
          { status: 400 }
        )
      );
    }

    const targetDate = parsedDate.data;

    const orderRows = await db
      .select({
        id: orders.id,
        userId: orders.userId,
        subscriptionId: orders.subscriptionId,
        deliveryDate: orders.deliveryDate,
        status: orders.status,
        totalAmount: orders.totalAmount,
        proofImageUrl: orders.proofImageUrl,
        failureReason: orders.failureReason,
        deliveredAt: orders.deliveredAt,
        customerName: users.name,
        customerPhone: users.phone,
        societyName: addresses.societyName,
        wing: addresses.wing,
        flatNo: addresses.flatNo,
        landmark: addresses.landmark,
        deliveryNote: addresses.deliveryNote,
        zoneName: deliveryZones.name,
        pincode: deliveryZones.pincode,
      })
      .from(orders)
      .innerJoin(users, eq(orders.userId, users.id))
      .innerJoin(addresses, eq(orders.addressId, addresses.id))
      .innerJoin(deliveryZones, eq(addresses.zoneId, deliveryZones.id))
      .where(eq(orders.deliveryDate, targetDate));

    const orderIds = orderRows.map((o) => o.id);
    const itemRows =
      orderIds.length > 0
        ? await db
            .select({
              id: orderItems.id,
              orderId: orderItems.orderId,
              productId: orderItems.productId,
              quantity: orderItems.quantity,
              unitPrice: orderItems.unitPrice,
              productName: products.name,
              category: products.category,
              unitLabel: products.unitLabel,
            })
            .from(orderItems)
            .innerJoin(products, eq(orderItems.productId, products.id))
            .where(inArray(orderItems.orderId, orderIds))
        : [];

    const itemsByOrder = new Map<string, typeof itemRows>();
    const loadMap = new Map<
      string,
      {
        productId: string;
        name: string;
        category: string;
        unitLabel: string;
        totalQuantity: number;
      }
    >();

    for (const item of itemRows) {
      const list = itemsByOrder.get(item.orderId) ?? [];
      list.push(item);
      itemsByOrder.set(item.orderId, list);

      const existingLoad = loadMap.get(item.productId);
      if (existingLoad) {
        existingLoad.totalQuantity += item.quantity;
      } else {
        loadMap.set(item.productId, {
          productId: item.productId,
          name: item.productName,
          category: item.category,
          unitLabel: item.unitLabel,
          totalQuantity: item.quantity,
        });
      }
    }

    const stops = orderRows
      .map((row) => ({
        ...row,
        items: itemsByOrder.get(row.id) ?? [],
      }))
      .sort((a, b) => {
        const zoneCmp = naturalCompare(a.zoneName, b.zoneName);
        if (zoneCmp !== 0) return zoneCmp;
        const socCmp = naturalCompare(a.societyName, b.societyName);
        if (socCmp !== 0) return socCmp;
        const wingCmp = naturalCompare(a.wing, b.wing);
        if (wingCmp !== 0) return wingCmp;
        return naturalCompare(a.flatNo, b.flatNo);
      });

    const statusCounts = {
      scheduled: 0,
      out_for_delivery: 0,
      delivered: 0,
      not_delivered: 0,
      pending: 0,
      all: stops.length,
    };

    for (const stop of stops) {
      statusCounts[stop.status] += 1;
      if (stop.status === "scheduled" || stop.status === "out_for_delivery") {
        statusCounts.pending += 1;
      }
    }

    const loadSummary = Array.from(loadMap.values()).sort((a, b) =>
      naturalCompare(a.name, b.name)
    );

    return withCors(
      request,
      NextResponse.json({
        date: targetDate,
        loadSummary,
        statusCounts,
        stops,
      })
    );
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return withCors(request, authRes);
    console.error("GET /api/admin/orders error:", error);
    return withCors(
      request,
      NextResponse.json({ error: "Internal server error" }, { status: 500 })
    );
  }
}
