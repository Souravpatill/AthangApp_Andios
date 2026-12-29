import { NextResponse } from "next/server";
import { db, paymentIntents } from "@athang/db";
import { razorpayCreateOrderSchema } from "@athang/shared";
import { authErrorResponse, requireAuth } from "@/lib/auth";
import { handleCorsOptions, withCors } from "@/lib/cors";
import {
  createCheckoutUrlParams,
  createRazorpayOrder,
  getRazorpayServerConfig,
  RazorpayApiError,
  RazorpayConfigError,
} from "@/lib/razorpay";

export function OPTIONS(request: Request) {
  return handleCorsOptions(request);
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

    const parsed = razorpayCreateOrderSchema.safeParse(rawBody);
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

    const { amountPaise } = parsed.data;
    const { keyId } = getRazorpayServerConfig();
    const receipt = `ath_${dbUser.id.slice(0, 8)}_${Date.now()}`;

    const rzpOrder = await createRazorpayOrder({
      amountPaise,
      receipt,
      notes: {
        userId: dbUser.id,
      },
    });

    await db.insert(paymentIntents).values({
      userId: dbUser.id,
      razorpayOrderId: rzpOrder.id,
      amountPaise,
      currency: "INR",
      status: "created",
    });

    const { exp, sig } = createCheckoutUrlParams(rzpOrder.id);

    return withCors(
      request,
      NextResponse.json({
        orderId: rzpOrder.id,
        amountPaise,
        currency: "INR",
        keyId,
        checkoutPath: `/pay/${encodeURIComponent(rzpOrder.id)}?exp=${exp}&sig=${sig}`,
      })
    );
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return withCors(request, authRes);

    if (error instanceof RazorpayConfigError) {
      console.error("POST /api/payments/razorpay/order config error:", error.message);
      return withCors(
        request,
        NextResponse.json(
          { error: "Online payments are temporarily unavailable" },
          { status: 503 }
        )
      );
    }

    if (error instanceof RazorpayApiError) {
      console.error("POST /api/payments/razorpay/order Razorpay error:", error.message);
      return withCors(
        request,
        NextResponse.json(
          { error: "Could not initialize payment order" },
          { status: 502 }
        )
      );
    }

    console.error("POST /api/payments/razorpay/order error:", error);
    return withCors(
      request,
      NextResponse.json({ error: "Internal server error" }, { status: 500 })
    );
  }
}
