import { NextResponse } from "next/server";
import { and, db, eq, ne, paymentIntents } from "@athang/db";
import {
  creditWalletFromRazorpay,
  PaymentIntentError,
  RazorpayConfigError,
  verifyRazorpayWebhookSignature,
} from "@/lib/razorpay";

interface RazorpayWebhookPayload {
  event?: string;
  payload?: {
    payment?: {
      entity?: {
        id?: string;
        order_id?: string;
        amount?: number;
        currency?: string;
        method?: string;
      };
    };
    order?: {
      entity?: {
        id?: string;
        amount_paid?: number;
        currency?: string;
      };
    };
  };
}

export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    const signatureHeader = request.headers.get("x-razorpay-signature");

    let isValidSignature = false;
    try {
      isValidSignature = verifyRazorpayWebhookSignature(
        rawBody,
        signatureHeader
      );
    } catch (error) {
      if (error instanceof RazorpayConfigError) {
        console.error("Razorpay webhook secret missing:", error.message);
        return NextResponse.json(
          { error: "Webhook secret not configured" },
          { status: 503 }
        );
      }
      throw error;
    }

    if (!isValidSignature) {
      return NextResponse.json(
        { error: "Invalid webhook signature" },
        { status: 401 }
      );
    }

    let body: RazorpayWebhookPayload;
    try {
      body = JSON.parse(rawBody) as RazorpayWebhookPayload;
    } catch {
      return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
    }

    const event = body.event;

    if (event === "payment.captured" || event === "order.paid") {
      const paymentEntity = body.payload?.payment?.entity;
      const orderEntity = body.payload?.order?.entity;

      const razorpayOrderId = paymentEntity?.order_id ?? orderEntity?.id;
      const razorpayPaymentId = paymentEntity?.id;
      const amountPaise = paymentEntity?.amount ?? orderEntity?.amount_paid;
      const currency = paymentEntity?.currency ?? orderEntity?.currency;
      const paymentMethod = paymentEntity?.method ?? null;

      if (
        !razorpayOrderId ||
        !razorpayPaymentId ||
        typeof amountPaise !== "number" ||
        !Number.isInteger(amountPaise) ||
        !currency
      ) {
        return NextResponse.json(
          { error: "Incomplete Razorpay event payload" },
          { status: 400 }
        );
      }

      const result = await creditWalletFromRazorpay({
        razorpayOrderId,
        razorpayPaymentId,
        expectedAmountPaise: amountPaise,
        expectedCurrency: currency,
        paymentMethod,
      });

      return NextResponse.json({
        ok: true,
        event,
        alreadyProcessed: result.alreadyProcessed,
      });
    }

    if (event === "payment.failed") {
      const paymentEntity = body.payload?.payment?.entity;
      const razorpayOrderId = paymentEntity?.order_id;
      if (razorpayOrderId) {
        await db
          .update(paymentIntents)
          .set({
            status: "failed",
            razorpayPaymentId: paymentEntity?.id ?? null,
            paymentMethod: paymentEntity?.method ?? null,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(paymentIntents.razorpayOrderId, razorpayOrderId),
              ne(paymentIntents.status, "captured")
            )
          );
      }

      return NextResponse.json({ ok: true, event });
    }

    return NextResponse.json({ ok: true, ignored: true, event: event ?? null });
  } catch (error) {
    if (error instanceof PaymentIntentError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      );
    }

    console.error("POST /api/webhooks/razorpay error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
