import { NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { db, deliveryZones } from "@athang/db";
import { pincodeSchema } from "@athang/shared";
import { handleCorsOptions, withCors } from "@/lib/cors";

export function OPTIONS(request: Request) {
  return handleCorsOptions(request);
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const rawPincode = searchParams.get("pincode") ?? "";

    const parsed = pincodeSchema.safeParse(rawPincode);
    if (!parsed.success) {
      return withCors(
        request,
        NextResponse.json(
          {
            error: parsed.error.issues[0]?.message ?? "Invalid pincode",
          },
          { status: 400 }
        )
      );
    }

    const zones = await db
      .select({
        id: deliveryZones.id,
        name: deliveryZones.name,
        pincode: deliveryZones.pincode,
      })
      .from(deliveryZones)
      .where(
        and(
          eq(deliveryZones.pincode, parsed.data),
          eq(deliveryZones.isServiceable, true)
        )
      )
      .orderBy(asc(deliveryZones.name));

    return withCors(
      request,
      NextResponse.json({
        pincode: parsed.data,
        serviceable: zones.length > 0,
        zones,
      })
    );
  } catch (error) {
    console.error("GET /api/serviceability error:", error);
    return withCors(
      request,
      NextResponse.json({ error: "Internal server error" }, { status: 500 })
    );
  }
}
