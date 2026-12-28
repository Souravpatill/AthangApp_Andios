import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { addresses, db, deliveryZones, users } from "@athang/db";
import { updateMeSchema } from "@athang/shared";
import { authErrorResponse, requireAuth } from "@/lib/auth";
import { handleCorsOptions, withCors } from "@/lib/cors";

class BadRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BadRequestError";
  }
}

class ConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConflictError";
  }
}

async function getDefaultAddress(userId: string) {
  const [row] = await db
    .select({
      id: addresses.id,
      zoneId: addresses.zoneId,
      zoneName: deliveryZones.name,
      pincode: deliveryZones.pincode,
      societyName: addresses.societyName,
      wing: addresses.wing,
      flatNo: addresses.flatNo,
      landmark: addresses.landmark,
      deliveryNote: addresses.deliveryNote,
      isDefault: addresses.isDefault,
    })
    .from(addresses)
    .innerJoin(deliveryZones, eq(addresses.zoneId, deliveryZones.id))
    .where(and(eq(addresses.userId, userId), eq(addresses.isDefault, true)))
    .limit(1);

  return row ?? null;
}

export function OPTIONS(request: Request) {
  return handleCorsOptions(request);
}

export async function GET(request: Request) {
  try {
    const { dbUser } = await requireAuth(request);
    const defaultAddress = await getDefaultAddress(dbUser.id);

    return withCors(
      request,
      NextResponse.json({
        user: dbUser,
        defaultAddress,
      })
    );
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return withCors(request, authRes);
    console.error("GET /api/me error:", error);
    return withCors(
      request,
      NextResponse.json({ error: "Internal server error" }, { status: 500 })
    );
  }
}

export async function PATCH(request: Request) {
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

    const parsed = updateMeSchema.safeParse(rawBody);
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

    const { name, phone, address } = parsed.data;

    const updatedUser = await db.transaction(async (tx) => {
      let currentUser = dbUser;

      if (name !== undefined || phone !== undefined) {
        const userPatch: { name?: string; phone?: string } = {};
        if (name !== undefined) userPatch.name = name;
        if (phone !== undefined) userPatch.phone = phone;

        try {
          const [updated] = await tx
            .update(users)
            .set(userPatch)
            .where(eq(users.id, dbUser.id))
            .returning();

          if (updated) {
            currentUser = updated;
          }
        } catch (err) {
          const pgErr = err as { code?: string };
          if (pgErr?.code === "23505") {
            throw new ConflictError(
              "This mobile number is already linked to another account"
            );
          }
          throw err;
        }
      }

      if (address !== undefined) {
        const [zone] = await tx
          .select()
          .from(deliveryZones)
          .where(
            and(
              eq(deliveryZones.pincode, address.pincode),
              eq(deliveryZones.isServiceable, true)
            )
          )
          .limit(1);

        if (!zone) {
          throw new BadRequestError(
            `Pincode ${address.pincode} is not currently serviceable`
          );
        }

        const [existingDefault] = await tx
          .select()
          .from(addresses)
          .where(
            and(eq(addresses.userId, dbUser.id), eq(addresses.isDefault, true))
          )
          .limit(1);

        const addressValues = {
          zoneId: zone.id,
          societyName: address.societyName,
          wing: address.wing ?? null,
          flatNo: address.flatNo,
          landmark: address.landmark ?? null,
          deliveryNote: address.deliveryNote ?? null,
          isDefault: true,
        };

        if (existingDefault) {
          await tx
            .update(addresses)
            .set(addressValues)
            .where(eq(addresses.id, existingDefault.id));
        } else {
          await tx.insert(addresses).values({
            userId: dbUser.id,
            ...addressValues,
          });
        }
      }

      return currentUser;
    });

    const defaultAddress = await getDefaultAddress(dbUser.id);

    return withCors(
      request,
      NextResponse.json({
        user: updatedUser,
        defaultAddress,
      })
    );
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return withCors(request, authRes);

    if (error instanceof BadRequestError) {
      return withCors(
        request,
        NextResponse.json({ error: error.message }, { status: 400 })
      );
    }

    if (error instanceof ConflictError) {
      return withCors(
        request,
        NextResponse.json({ error: error.message }, { status: 409 })
      );
    }

    console.error("PATCH /api/me error:", error);
    return withCors(
      request,
      NextResponse.json({ error: "Internal server error" }, { status: 500 })
    );
  }
}
