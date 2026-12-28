import { NextResponse } from "next/server";
import { asc } from "drizzle-orm";
import { db, products } from "@athang/db";
import { handleCorsOptions, withCors } from "@/lib/cors";

export function OPTIONS(request: Request) {
  return handleCorsOptions(request);
}

export async function GET(request: Request) {
  try {
    const items = await db
      .select({
        id: products.id,
        name: products.name,
        category: products.category,
        unitLabel: products.unitLabel,
        price: products.price,
        isSubscriptionEligible: products.isSubscriptionEligible,
        inStock: products.inStock,
      })
      .from(products)
      .orderBy(asc(products.category), asc(products.name));

    return withCors(
      request,
      NextResponse.json({
        products: items,
      })
    );
  } catch (error) {
    console.error("GET /api/products error:", error);
    return withCors(
      request,
      NextResponse.json({ error: "Internal server error" }, { status: 500 })
    );
  }
}
