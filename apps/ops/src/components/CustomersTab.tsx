"use client";

import {
  AlertCircle,
  CheckCircle2,
  IndianRupee,
  Loader2,
  Phone,
  Search,
  Users,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";

interface CustomerAddress {
  societyName: string;
  wing: string | null;
  flatNo: string;
  zoneName: string;
  pincode: string;
}

interface CustomerPlan {
  quantity: number;
  frequency: string;
  status: string;
  productName: string;
  unitLabel: string;
}

interface CustomerRow {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  walletBalance: string;
  isActive: boolean;
  defaultAddress: CustomerAddress | null;
  activePlans: CustomerPlan[];
}

function generateUuidV4Fallback(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function parsePaise(amountStr: string): number {
  const trimmed = amountStr.trim();
  const neg = trimmed.startsWith("-");
  const clean = neg ? trimmed.slice(1) : trimmed;
  const [r = "0", p = ""] = clean.split(".");
  const paise = Number(r) * 100 + Number(p.padEnd(2, "0").slice(0, 2));
  return neg ? -paise : paise;
}

function formatBalanceDisplay(amountStr: string): {
  label: string;
  badgeClass: string;
} {
  const paise = parsePaise(amountStr);
  const abs = Math.abs(paise);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, "0");

  if (paise < 0) {
    return {
      label: `₹${whole}.${frac} due`,
      badgeClass: "bg-missed-surface text-missed",
    };
  }
  if (paise > 0) {
    return {
      label: `₹${whole}.${frac} advance`,
      badgeClass: "bg-delivered-surface text-delivered",
    };
  }
  return {
    label: "Settled",
    badgeClass: "bg-muted text-muted-foreground",
  };
}

export function CustomersTab() {
  const [query, setQuery] = useState("");
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Record Payment modal state
  const [paymentTarget, setPaymentTarget] = useState<CustomerRow | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState<string>("");
  const [amount, setAmount] = useState("");
  const [paymentRef, setPaymentRef] = useState("");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const fetchCustomers = useCallback(async (search: string) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/admin/customers?q=${encodeURIComponent(search.trim())}`,
        { method: "GET" }
      );
      const body = (await res.json()) as {
        customers?: CustomerRow[];
        error?: string;
      };
      if (!res.ok) {
        setErrorMsg(body.error ?? "Could not load customers.");
        return;
      }
      setCustomers(body.customers ?? []);
    } catch {
      setErrorMsg("Network error loading customers.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchCustomers(query);
    }, 250);
    return () => clearTimeout(timer);
  }, [query, fetchCustomers]);

  function openPaymentModal(customer: CustomerRow) {
    setPaymentTarget(customer);
    setIdempotencyKey(generateUuidV4Fallback());
    setAmount("");
    setPaymentRef("");
    setNote("");
    setModalError(null);
  }

  function closePaymentModal() {
    if (submitting) return;
    setPaymentTarget(null);
    setIdempotencyKey("");
    setModalError(null);
  }

  async function handleRecordPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!paymentTarget || submitting) return;

    setSubmitting(true);
    setModalError(null);

    try {
      const res = await fetch("/api/admin/ledger/credit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: paymentTarget.id,
          amount: amount.trim(),
          idempotencyKey,
          paymentRef: paymentRef.trim() || undefined,
          note: note.trim() || undefined,
        }),
      });

      const body = (await res.json()) as {
        walletBalance?: string;
        alreadyProcessed?: boolean;
        error?: string;
      };

      if (!res.ok) {
        setModalError(body.error ?? "Could not record payment.");
        return;
      }

      if (body.walletBalance !== undefined) {
        setCustomers((prev) =>
          prev.map((c) =>
            c.id === paymentTarget.id
              ? { ...c, walletBalance: body.walletBalance! }
              : c
          )
        );
      }

      setToastMsg(
        body.alreadyProcessed
          ? `Payment already recorded for ${paymentTarget.name}.`
          : `Recorded ₹${amount.trim()} for ${paymentTarget.name}.`
      );
      setPaymentTarget(null);
      setIdempotencyKey("");
    } catch {
      setModalError("Network error recording payment.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex-1 px-5 pt-4 flex flex-col gap-4">
      <div>
        <h1 className="font-serif text-xl text-foreground">
          Customers & Ledger
        </h1>
        <p className="text-xs text-muted-foreground">
          Search households and record Cash / UPI payments.
        </p>
      </div>

      {/* Search Bar */}
      <div className="flex items-center bg-card border border-border rounded-md px-3.5 min-h-[44px] focus-within:border-primary">
        <Search className="w-4 h-4 text-muted-foreground shrink-0" strokeWidth={1.75} />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search name, mobile, or email..."
          className="flex-1 bg-transparent text-sm text-foreground ml-2.5 py-2 outline-none"
        />
        {query ? (
          <button
            type="button"
            onClick={() => setQuery("")}
            className="w-[36px] h-[36px] flex items-center justify-center text-muted-foreground"
            aria-label="Clear search"
          >
            <X className="w-4 h-4" />
          </button>
        ) : null}
      </div>

      {toastMsg ? (
        <div className="flex items-center gap-2.5 bg-delivered-surface border border-delivered/20 rounded-md px-3.5 py-3">
          <CheckCircle2 className="w-4 h-4 text-delivered shrink-0" strokeWidth={1.75} />
          <p className="text-xs font-medium text-delivered flex-1">{toastMsg}</p>
        </div>
      ) : null}

      {errorMsg ? (
        <div className="flex items-center gap-2.5 bg-missed-surface border border-missed/20 rounded-md px-3.5 py-3">
          <AlertCircle className="w-4 h-4 text-missed shrink-0" strokeWidth={1.75} />
          <p className="text-xs font-medium text-missed flex-1">{errorMsg}</p>
        </div>
      ) : null}

      {loading ? (
        <div className="flex flex-col gap-3">
          <div className="h-28 bg-muted rounded-xl animate-pulse" />
          <div className="h-28 bg-muted rounded-xl animate-pulse" />
        </div>
      ) : customers.length === 0 ? (
        <div className="bg-card border border-border rounded-xl p-6 text-center">
          <Users className="w-7 h-7 text-muted-foreground mx-auto mb-2" strokeWidth={1.75} />
          <p className="font-semibold text-sm text-foreground">
            No matching customers
          </p>
          <p className="text-xs text-muted-foreground mt-1">
            Try searching by a different name, phone, or email.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-3 pb-4">
          {customers.map((customer) => {
            const bal = formatBalanceDisplay(customer.walletBalance);
            const addr = customer.defaultAddress;
            return (
              <article
                key={customer.id}
                className="bg-card border border-border rounded-xl p-4 shadow-card flex flex-col gap-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-sm text-foreground truncate">
                      {customer.name}
                    </div>
                    <div className="text-xs text-muted-foreground truncate">
                      {customer.phone
                        ? `+91 ${customer.phone}`
                        : customer.email ?? "No contact on file"}
                    </div>
                  </div>

                  <span
                    className={`px-2.5 py-1 rounded-full text-xs font-bold tabular-nums shrink-0 ${bal.badgeClass}`}
                  >
                    {bal.label}
                  </span>
                </div>

                {addr ? (
                  <div className="text-xs text-muted-foreground">
                    {addr.wing ? `${addr.wing}-` : ""}
                    {addr.flatNo}, {addr.societyName} ({addr.zoneName})
                  </div>
                ) : null}

                {customer.activePlans.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {customer.activePlans.map((p, idx) => (
                      <span
                        key={idx}
                        className="px-2 py-0.5 rounded bg-muted text-[11px] font-medium text-foreground"
                      >
                        {p.quantity}× {p.unitLabel} ({p.frequency} • {p.status})
                      </span>
                    ))}
                  </div>
                ) : null}

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => openPaymentModal(customer)}
                    className="flex-1 min-h-[44px] rounded-md bg-primary text-primary-foreground font-semibold text-xs flex items-center justify-center gap-1.5"
                  >
                    <IndianRupee className="w-3.5 h-3.5" strokeWidth={1.75} />
                    Record Payment
                  </button>

                  {customer.phone ? (
                    <a
                      href={`tel:${customer.phone}`}
                      className="w-[44px] h-[44px] rounded-md border border-border bg-background flex items-center justify-center shrink-0"
                      aria-label={`Call ${customer.name}`}
                    >
                      <Phone className="w-4 h-4 text-primary" strokeWidth={1.75} />
                    </a>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Record Payment Modal */}
      {paymentTarget ? (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-end justify-center"
          onClick={closePaymentModal}
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={(e) => void handleRecordPayment(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-card border-t border-border rounded-t-2xl p-5 pb-7"
          >
            <div className="flex items-center justify-between mb-1">
              <h2 className="font-serif text-lg text-foreground">
                Record Payment • {paymentTarget.name}
              </h2>
              <button
                type="button"
                onClick={closePaymentModal}
                disabled={submitting}
                className="w-[44px] h-[44px] rounded-full flex items-center justify-center text-muted-foreground"
                aria-label="Close payment modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-muted-foreground mb-4 tabular-nums">
              Current balance: {formatBalanceDisplay(paymentTarget.walletBalance).label}
            </p>

            {modalError ? (
              <div className="flex items-center gap-2 bg-missed-surface border border-missed/20 rounded-md px-3 py-2.5 mb-3">
                <AlertCircle className="w-4 h-4 text-missed shrink-0" />
                <p className="text-xs font-medium text-missed">{modalError}</p>
              </div>
            ) : null}

            <label className="block text-xs font-medium text-foreground mb-1">
              Amount Received (₹)
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="500.00"
              className="w-full bg-background border border-border rounded-md px-3.5 min-h-[44px] text-base font-semibold tabular-nums text-foreground mb-3 outline-none focus:border-primary"
              disabled={submitting}
              required
            />

            <label className="block text-xs font-medium text-foreground mb-1">
              Payment Mode / UPI Ref (Optional)
            </label>
            <input
              type="text"
              value={paymentRef}
              onChange={(e) => setPaymentRef(e.target.value)}
              placeholder="Cash / GPay UTR 4123..."
              className="w-full bg-background border border-border rounded-md px-3.5 min-h-[44px] text-sm text-foreground mb-3 outline-none focus:border-primary"
              disabled={submitting}
            />

            <label className="block text-xs font-medium text-foreground mb-1">
              Note (Optional)
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="December bill settled"
              className="w-full bg-background border border-border rounded-md px-3.5 min-h-[44px] text-sm text-foreground mb-5 outline-none focus:border-primary"
              disabled={submitting}
            />

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[48px] rounded-md bg-primary text-primary-foreground font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                "Confirm & Credit Ledger"
              )}
            </button>
          </form>
        </div>
      ) : null}
    </main>
  );
}
