import { NextResponse } from "next/server";
import { and, asc, desc, eq, gte, inArray, lte, ne } from "drizzle-orm";
import {
  addresses,
  db,
  deliveryZones,
  products,
  subscriptionOverrides,
  subscriptions,
} from "@athang/db";
import {
  addDaysIST,
  createSubscriptionSchema,
  formatServerTimeIST,
  getEarliestEditableDateIST,
  getTodayIST,
  getTomorrowIST,
  isDateEditableIST,
} from "@athang/shared";
import { authErrorResponse, requireAuth } from "@/lib/auth";
import { handleCorsOptions, withCors } from "@/lib/cors";

export function OPTIONS(request: Request) {
  return handleCorsOptions(request);
}

export async function GET(request: Request) {
  try {
    const { dbUser } = await requireAuth(request);

    const { searchParams } = new URL(request.url);
    const includeCancelled = searchParams.get("includeCancelled") === "true";

    const conditions = [eq(subscriptions.userId, dbUser.id)];
    if (!includeCancelled) {
      conditions.push(ne(subscriptions.status, "cancelled"));
    }

    const rows = await db
      .select({
        id: subscriptions.id,
        userId: subscriptions.userId,
        productId: subscriptions.productId,
        addressId: subscriptions.addressId,
        quantity: subscriptions.quantity,
        frequency: subscriptions.frequency,
        customDays: subscriptions.customDays,
        status: subscriptions.status,
        pauseFrom: subscriptions.pauseFrom,
        pauseTo: subscriptions.pauseTo,
        startDate: subscriptions.startDate,
        product: {
          id: products.id,
          name: products.name,
          category: products.category,
          unitLabel: products.unitLabel,
          price: products.price,
          inStock: products.inStock,
        },
        address: {
          id: addresses.id,
          societyName: addresses.societyName,
          wing: addresses.wing,
          flatNo: addresses.flatNo,
          zoneName: deliveryZones.name,
          pincode: deliveryZones.pincode,
        },
      })
      .from(subscriptions)
      .innerJoin(products, eq(subscriptions.productId, products.id))
      .innerJoin(addresses, eq(subscriptions.addressId, addresses.id))
      .innerJoin(deliveryZones, eq(addresses.zoneId, deliveryZones.id))
      .where(and(...conditions))
      .orderBy(desc(subscriptions.startDate), asc(products.name));

    const now = new Date();
    const todayDate = getTodayIST(now);
    const tomorrowDate = getTomorrowIST(now);
    const earliestEditableDate = getEarliestEditableDateIST(now);
    const windowEndDate = addDaysIST(todayDate, 13);

    const subIds = rows.map((r) => r.id);
    const overrides =
      subIds.length > 0
        ? await db
            .select({
              id: subscriptionOverrides.id,
              subscriptionId: subscriptionOverrides.subscriptionId,
              deliveryDate: subscriptionOverrides.deliveryDate,
              overrideQuantity: subscriptionOverrides.overrideQuantity,
            })
            .from(subscriptionOverrides)
            .where(
              and(
                inArray(subscriptionOverrides.subscriptionId, subIds),
                gte(subscriptionOverrides.deliveryDate, todayDate),
                lte(subscriptionOverrides.deliveryDate, windowEndDate)
              )
            )
            .orderBy(asc(subscriptionOverrides.deliveryDate))
        : [];

    return withCors(
      request,
      NextResponse.json({
        subscriptions: rows,
        overrides,
        cutoff: {
          serverTimeIST: formatServerTimeIST(now),
          todayDate,
          tomorrowDate,
          isTomorrowEditable: isDateEditableIST(tomorrowDate, now),
          earliestEditableDate,
        },
      })
    );
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return withCors(request, authRes);
    console.error("GET /api/subscriptions error:", error);
    return withCors(
      request,
      NextResponse.json({ error: "Internal server error" }, { status: 500 })
    );
  }
}

export async function POST(request: Request) {
  try {
    const { dbUser } = await requireAuth(request);

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return withCors(
        request,
        NextResponse.json({ error: "Invalid JSON body" }, { status: 400 })
      );
    }

    const parsed = createSubscriptionSchema.safeParse(rawBody);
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

    const { productId, addressId, quantity, frequency, customDays } =
      parsed.data;

    const [product] = await db
      .select()
      .from(products)
      .where(eq(products.id, productId))
      .limit(1);

    if (!product) {
      return withCors(
        request,
        NextResponse.json({ error: "Product not found" }, { status: 404 })
      );
    }

    if (!product.isSubscriptionEligible) {
      return withCors(
        request,
        NextResponse.json(
          { error: "This product is not eligible for subscriptions" },
          { status: 400 }
        )
      );
    }

    if (!product.inStock) {
      return withCors(
        request,
        NextResponse.json(
          { error: "This product is currently out of stock" },
          { status: 400 }
        )
      );
    }

    const [address] = await db
      .select()
      .from(addresses)
      .where(and(eq(addresses.id, addressId), eq(addresses.userId, dbUser.id)))
      .limit(1);

    if (!address) {
      return withCors(
        request,
        NextResponse.json(
          { error: "Delivery address not found" },
          { status: 404 }
        )
      );
    }

    const now = new Date();
    const earliestEditableDate = getEarliestEditableDateIST(now);
    const startDate = parsed.data.startDate ?? earliestEditableDate;

    if (startDate < earliestEditableDate) {
      return withCors(
        request,
        NextResponse.json(
          {
            error: `10:00 PM IST cutoff applies. Earliest start date is ${earliestEditableDate}.`,
          },
          { status: 409 }
        )
      );
    }

    const [created] = await db
      .insert(subscriptions)
      .values({
        userId: dbUser.id,
        productId,
        addressId,
        quantity,
        frequency,
        customDays: frequency === "custom" ? (customDays ?? []) : null,
        status: "active",
        startDate,
      })
      .returning();

    return withCors(
      request,
      NextResponse.json({ subscription: created }, { status: 201 })
    );
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return withCors(request, authRes);
    console.error("POST /api/subscriptions error:", error);
    return withCors(
      request,
      NextResponse.json({ error: "Internal server error" }, { status: 500 })
    );
  }
}
