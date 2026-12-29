import Link from "next/link";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { db, eq, paymentIntents } from "@athang/db";
import {
  formatPaiseToRupees,
  isAllowedAppReturnUrl,
  verifyCheckoutUrlParams,
} from "@/lib/razorpay";
import { RazorpayCheckoutClient } from "./RazorpayCheckoutClient";

export const dynamic = "force-dynamic";

interface PayPageProps {
  params: Promise<{ orderId: string }>;
  searchParams: Promise<{ exp?: string; sig?: string; returnUrl?: string }>;
}

function buildReturnHref(
  baseReturnUrl: string,
  params: Record<string, string>
): string {
  const url = new URL(baseReturnUrl);
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }
  return url.toString();
}

function StatusCard({
  variant,
  title,
  message,
  href,
  ctaLabel,
}: {
  variant: "error" | "success";
  title: string;
  message: string;
  href: string;
  ctaLabel: string;
}) {
  const isSuccess = variant === "success";
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-8">
      <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 text-center shadow-card">
        <div className="mb-4 flex flex-col items-center">
          <span className="font-script text-4xl leading-none text-primary">
            Athang
          </span>
          <span className="mt-1 font-serif text-[11px] font-semibold uppercase tracking-[0.22em] text-accent">
            Dairy Farm
          </span>
        </div>

        <div
          className={`mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full ${
            isSuccess
              ? "bg-delivered-surface text-delivered"
              : "bg-missed-surface text-missed"
          }`}
        >
          {isSuccess ? (
            <CheckCircle2 className="h-6 w-6" strokeWidth={1.75} />
          ) : (
            <AlertCircle className="h-6 w-6" strokeWidth={1.75} />
          )}
        </div>

        <h1 className="font-serif text-xl font-semibold text-primary">
          {title}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">{message}</p>

        <Link
          href={href}
          className="mt-6 inline-flex min-h-[44px] w-full items-center justify-center rounded-md bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-95"
        >
          {ctaLabel}
        </Link>
      </div>
    </main>
  );
}

export default async function PayOrderPage({
  params,
  searchParams,
}: PayPageProps) {
  const { orderId } = await params;
  const { exp, sig, returnUrl } = await searchParams;

  const safeReturnUrl =
    returnUrl && isAllowedAppReturnUrl(returnUrl)
      ? returnUrl
      : "athang://passbook";

  if (!verifyCheckoutUrlParams(orderId, exp, sig, returnUrl)) {
    return (
      <StatusCard
        variant="error"
        title="Checkout Link Expired"
        message="For your security, this wallet top-up link has expired or is invalid. Please start a new top-up from the Athang app."
        href={buildReturnHref(safeReturnUrl, { status: "expired" })}
        ctaLabel="Return to Athang App"
      />
    );
  }

  const [intent] = await db
    .select({
      razorpayOrderId: paymentIntents.razorpayOrderId,
      amountPaise: paymentIntents.amountPaise,
      currency: paymentIntents.currency,
      status: paymentIntents.status,
    })
    .from(paymentIntents)
    .where(eq(paymentIntents.razorpayOrderId, orderId))
    .limit(1);

  if (!intent) {
    return (
      <StatusCard
        variant="error"
        title="Order Not Found"
        message="We could not find this wallet top-up order. Please return to the Athang app and try again."
        href={buildReturnHref(safeReturnUrl, { status: "not_found" })}
        ctaLabel="Return to Athang App"
      />
    );
  }

  if (intent.status === "captured") {
    return (
      <StatusCard
        variant="success"
        title="Top-Up Completed"
        message={`₹${formatPaiseToRupees(intent.amountPaise)} has already been added to your Athang wallet.`}
        href={buildReturnHref(safeReturnUrl, {
          status: "success",
          razorpay_order_id: intent.razorpayOrderId,
        })}
        ctaLabel="Return to Athang App"
      />
    );
  }

  const keyId =
    process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID?.trim() ||
    process.env.RAZORPAY_KEY_ID?.trim() ||
    "";

  if (!keyId) {
    return (
      <StatusCard
        variant="error"
        title="Checkout Unavailable"
        message="Online payments are temporarily unavailable. Please try again shortly."
        href={buildReturnHref(safeReturnUrl, { status: "unavailable" })}
        ctaLabel="Return to Athang App"
      />
    );
  }

  const upiOnly = process.env.NEXT_PUBLIC_RAZORPAY_UPI_ONLY === "true";

  return (
    <RazorpayCheckoutClient
      orderId={intent.razorpayOrderId}
      amountPaise={intent.amountPaise}
      currency={intent.currency}
      keyId={keyId}
      upiOnly={upiOnly}
      returnUrl={safeReturnUrl}
    />
  );
}
