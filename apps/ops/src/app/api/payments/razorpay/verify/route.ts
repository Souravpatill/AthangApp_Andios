import { NextResponse } from "next/server";
import { razorpayVerifySchema } from "@athang/shared";
import { authErrorResponse, requireAuth } from "@/lib/auth";
import { handleCorsOptions, withCors } from "@/lib/cors";
import {
  creditWalletFromRazorpay,
  PaymentIntentError,
  RazorpayConfigError,
  verifyRazorpayPaymentSignature,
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

    const parsed = razorpayVerifySchema.safeParse(rawBody);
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

    const { razorpayOrderId, razorpayPaymentId, razorpaySignature } = parsed.data;

    const isValidSignature = verifyRazorpayPaymentSignature({
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
    });

    if (!isValidSignature) {
      return withCors(
        request,
        NextResponse.json({ error: "Invalid payment signature" }, { status: 401 })
      );
    }

    const result = await creditWalletFromRazorpay({
      razorpayOrderId,
      razorpayPaymentId,
      expectedUserId: dbUser.id,
    });

    return withCors(
      request,
      NextResponse.json({
        ok: true,
        walletBalance: result.walletBalance,
        alreadyProcessed: result.alreadyProcessed,
        amountPaise: result.amountPaise,
      })
    );
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return withCors(request, authRes);

    if (error instanceof PaymentIntentError) {
      return withCors(
        request,
        NextResponse.json({ error: error.message }, { status: error.status })
      );
    }

    if (error instanceof RazorpayConfigError) {
      console.error("POST /api/payments/razorpay/verify config error:", error.message);
      return withCors(
        request,
        NextResponse.json(
          { error: "Online payments are temporarily unavailable" },
          { status: 503 }
        )
      );
    }

    console.error("POST /api/payments/razorpay/verify error:", error);
    return withCors(
      request,
      NextResponse.json({ error: "Internal server error" }, { status: 500 })
    );
  }
}
