"use client";

import {
  getTodayIST,
  getTomorrowIST,
  parseDateUTC,
  type OrderIssueReason,
} from "@athang/shared";
import {
  AlertCircle,
  BarChart3,
  Camera,
  CheckCircle2,
  Loader2,
  LogOut,
  Package,
  Phone,
  RefreshCw,
  StickyNote,
  Truck,
  Users,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { IssueBottomSheet } from "./IssueBottomSheet";

interface OrderItemRow {
  id: string;
  productId: string;
  quantity: number;
  unitPrice: string;
  productName: string;
  category: string;
  unitLabel: string;
}

interface RouteStop {
  id: string;
  userId: string;
  deliveryDate: string;
  status: "scheduled" | "out_for_delivery" | "delivered" | "not_delivered";
  totalAmount: string;
  proofImageUrl: string | null;
  failureReason: string | null;
  deliveredAt: string | null;
  customerName: string;
  customerPhone: string | null;
  societyName: string;
  wing: string | null;
  flatNo: string;
  landmark: string | null;
  deliveryNote: string | null;
  zoneName: string;
  pincode: string;
  items: OrderItemRow[];
}

interface LoadSummaryItem {
  productId: string;
  name: string;
  category: string;
  unitLabel: string;
  totalQuantity: number;
}

interface StatusCounts {
  scheduled: number;
  out_for_delivery: number;
  delivered: number;
  not_delivered: number;
  pending: number;
  all: number;
}

interface AdminOrdersResponse {
  date: string;
  loadSummary: LoadSummaryItem[];
  statusCounts: StatusCounts;
  stops: RouteStop[];
}

type NavTab = "route" | "production" | "customers" | "analytics";
type StatusFilter = "pending" | "delivered" | "all";

const SHORT_WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const ISSUE_LABELS: Record<string, string> = {
  gate_closed: "Gate closed",
  customer_unreachable: "Customer unreachable",
  out_of_stock: "Out of stock",
};

function formatHeaderDate(dateStr: string): string {
  const utc = new Date(parseDateUTC(dateStr));
  return `${SHORT_WEEKDAYS[utc.getUTCDay()]} ${utc.getUTCDate()} ${SHORT_MONTHS[utc.getUTCMonth()]}`;
}

function formatFlatBadge(stop: RouteStop): string {
  return stop.wing ? `${stop.wing}-${stop.flatNo}` : stop.flatNo;
}

async function compressImageToJpeg(file: File): Promise<Blob> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not decode image"));
      el.src = objectUrl;
    });

    const maxDim = 1280;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return file;
    }

    ctx.drawImage(img, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/jpeg", 0.75)
    );
    return blob ?? file;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function MorningRouteShell({ ownerName }: { ownerName: string }) {
  const todayIST = getTodayIST();
  const tomorrowIST = getTomorrowIST();

  const [activeTab, setActiveTab] = useState<NavTab>("route");
  const [selectedDate, setSelectedDate] = useState<string>(todayIST);
  const [filter, setFilter] = useState<StatusFilter>("pending");

  const [data, setData] = useState<AdminOrdersResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [savingOrderId, setSavingOrderId] = useState<string | null>(null);
  const [uploadingOrderId, setUploadingOrderId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pendingProofs, setPendingProofs] = useState<Record<string, string>>(
    {}
  );

  const [issueTarget, setIssueTarget] = useState<RouteStop | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadTargetStopRef = useRef<RouteStop | null>(null);

  const fetchRoute = useCallback(async (targetDate: string) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/admin/orders?date=${encodeURIComponent(targetDate)}`,
        { method: "GET" }
      );
      const body = (await res.json()) as AdminOrdersResponse & {
        error?: string;
      };
      if (!res.ok) {
        setErrorMsg(body.error ?? "Failed to load morning route.");
        return;
      }
      setData(body);
    } catch {
      setErrorMsg("Network error loading morning route.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchRoute(selectedDate);
  }, [selectedDate, fetchRoute]);

  async function handleGenerateSheet() {
    if (generating) return;
    setGenerating(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/admin/orders/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date: selectedDate }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) {
        setErrorMsg(body.error ?? "Could not generate route sheet.");
        return;
      }
      await fetchRoute(selectedDate);
    } catch {
      setErrorMsg("Network error generating route sheet.");
    } finally {
      setGenerating(false);
    }
  }

  async function handleUpdateStatus(
    stop: RouteStop,
    status: "delivered" | "not_delivered",
    failureReason?: OrderIssueReason,
    explicitProofUrl?: string
  ) {
    if (savingOrderId) return;
    setSavingOrderId(stop.id);
    setErrorMsg(null);

    const proofImageUrl =
      explicitProofUrl ?? pendingProofs[stop.id] ?? undefined;

    try {
      const res = await fetch(`/api/admin/orders/${stop.id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status,
          failureReason,
          proofImageUrl,
        }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) {
        setErrorMsg(body.error ?? "Could not update stop status.");
        return;
      }

      setIssueTarget(null);
      await fetchRoute(selectedDate);
    } catch {
      setErrorMsg("Network error updating stop status.");
    } finally {
      setSavingOrderId(null);
    }
  }

  function triggerCameraForStop(stop: RouteStop) {
    uploadTargetStopRef.current = stop;
    fileInputRef.current?.click();
  }

  async function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    const targetStop = uploadTargetStopRef.current;
    e.target.value = "";
    if (!file || !targetStop) return;

    setUploadingOrderId(targetStop.id);
    setErrorMsg(null);

    try {
      const compressed = await compressImageToJpeg(file);
      const formData = new FormData();
      formData.append("orderId", targetStop.id);
      formData.append("deliveryDate", targetStop.deliveryDate);
      formData.append("file", compressed, "proof.jpg");

      const uploadRes = await fetch("/api/admin/orders/upload-proof", {
        method: "POST",
        body: formData,
      });
      const uploadBody = (await uploadRes.json()) as {
        proofImageUrl?: string;
        error?: string;
      };

      if (!uploadRes.ok || !uploadBody.proofImageUrl) {
        setErrorMsg(uploadBody.error ?? "Could not upload proof photo.");
        return;
      }

      const proofUrl = uploadBody.proofImageUrl;
      setPendingProofs((prev) => ({ ...prev, [targetStop.id]: proofUrl }));

      if (targetStop.status === "delivered") {
        await handleUpdateStatus(targetStop, "delivered", undefined, proofUrl);
      }
    } catch {
      setErrorMsg("Failed to process or upload proof photo.");
    } finally {
      setUploadingOrderId(null);
    }
  }

  async function handleSignOut() {
    const supabase = createBrowserSupabaseClient();
    await supabase.auth.signOut();
    window.location.assign("/login");
  }

  const filteredStops = useMemo(() => {
    const stops = data?.stops ?? [];
    if (filter === "pending") {
      return stops.filter(
        (s) => s.status === "scheduled" || s.status === "out_for_delivery"
      );
    }
    if (filter === "delivered") {
      return stops.filter((s) => s.status === "delivered");
    }
    return stops;
  }, [data?.stops, filter]);

  const firstPendingStopId = useMemo(() => {
    const first = filteredStops.find(
      (s) => s.status === "scheduled" || s.status === "out_for_delivery"
    );
    return first?.id ?? null;
  }, [filteredStops]);

  const groupedStops = useMemo(() => {
    const groups: Array<{ header: string; stops: RouteStop[] }> = [];
    for (const stop of filteredStops) {
      const header = `${stop.societyName}${stop.wing ? ` — ${stop.wing}` : ""}`;
      const last = groups[groups.length - 1];
      if (last && last.header === header) {
        last.stops.push(stop);
      } else {
        groups.push({ header, stops: [stop] });
      }
    }
    return groups;
  }, [filteredStops]);

  const counts = data?.statusCounts ?? {
    scheduled: 0,
    out_for_delivery: 0,
    delivered: 0,
    not_delivered: 0,
    pending: 0,
    all: 0,
  };

  const loadText =
    data && data.loadSummary.length > 0
      ? `Load: ${data.loadSummary
          .map((l) => `${l.totalQuantity}× ${l.unitLabel} ${l.name.replace(/^Pure A2\s*/i, "")}`)
          .join(" • ")}`
      : "Load: No items scheduled";

  return (
    <div className="min-h-screen max-w-[440px] mx-auto bg-background flex flex-col pb-24">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => void handleFileSelected(e)}
      />

      {/* Top High-Contrast Sunlight Header */}
      <header className="bg-primary text-primary-foreground px-5 py-4">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <div>
            <div className="text-base font-semibold tabular-nums">
              {formatHeaderDate(selectedDate)} • {counts.delivered} / {counts.all}{" "}
              Delivered
            </div>
            <div className="text-[11px] text-primary-foreground/75">
              Athang Ops • {ownerName}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void fetchRoute(selectedDate)}
              disabled={loading}
              className="w-[44px] h-[44px] rounded-md bg-delivered/60 flex items-center justify-center"
              aria-label="Refresh route"
            >
              <RefreshCw
                className={`w-4 h-4 ${loading ? "animate-spin" : ""}`}
                strokeWidth={1.75}
              />
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="w-[44px] h-[44px] rounded-md bg-delivered/60 flex items-center justify-center"
              aria-label="Sign out"
            >
              <LogOut className="w-4 h-4" strokeWidth={1.75} />
            </button>
          </div>
        </div>

        {/* Date Toggle & Load Pill */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="inline-flex items-center px-3 py-1.5 rounded-sm bg-delivered text-primary-foreground text-xs font-medium tabular-nums">
            {loadText}
          </div>

          <div className="flex items-center bg-delivered/50 rounded-md p-0.5">
            <button
              type="button"
              onClick={() => setSelectedDate(todayIST)}
              className={`px-2.5 py-1.5 rounded text-xs font-semibold min-h-[34px] ${
                selectedDate === todayIST
                  ? "bg-card text-primary"
                  : "text-primary-foreground/85"
              }`}
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => setSelectedDate(tomorrowIST)}
              className={`px-2.5 py-1.5 rounded text-xs font-semibold min-h-[34px] ${
                selectedDate === tomorrowIST
                  ? "bg-card text-primary"
                  : "text-primary-foreground/85"
              }`}
            >
              Tomorrow
            </button>
          </div>
        </div>
      </header>

      {/* Main Body */}
      {activeTab === "route" ? (
        <main className="flex-1 px-5 pt-4 flex flex-col gap-4">
          {errorMsg ? (
            <div className="flex items-center gap-2.5 bg-missed-surface border border-missed/20 rounded-md px-3.5 py-3">
              <AlertCircle
                className="w-4 h-4 text-missed shrink-0"
                strokeWidth={1.75}
              />
              <p className="text-xs font-medium text-missed flex-1">
                {errorMsg}
              </p>
            </div>
          ) : null}

          {/* Quick Filter Tabs */}
          <div className="grid grid-cols-3 gap-2" role="tablist">
            {(
              [
                { key: "pending", label: `Pending (${counts.pending})` },
                { key: "delivered", label: `Delivered (${counts.delivered})` },
                { key: "all", label: `All (${counts.all})` },
              ] as const
            ).map((tab) => {
              const active = filter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilter(tab.key)}
                  className={`min-h-[44px] px-2 rounded-md text-xs font-semibold tabular-nums border ${
                    active
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-card text-foreground border-border"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {loading && !data ? (
            <div className="flex flex-col gap-3">
              <div className="h-36 bg-muted rounded-xl animate-pulse" />
              <div className="h-36 bg-muted rounded-xl animate-pulse" />
            </div>
          ) : counts.all === 0 ? (
            <div className="bg-card border border-border rounded-xl p-6 text-center">
              <p className="font-serif text-lg text-foreground mb-1">
                No route sheet generated yet
              </p>
              <p className="text-xs text-muted-foreground mb-4">
                Generate morning stops for {formatHeaderDate(selectedDate)} from active subscriptions and overrides.
              </p>
              <button
                type="button"
                onClick={() => void handleGenerateSheet()}
                disabled={generating}
                className="min-h-[48px] px-5 rounded-md bg-primary text-primary-foreground font-semibold text-sm inline-flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {generating ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  "Generate Sheet"
                )}
              </button>
            </div>
          ) : filteredStops.length === 0 ? (
            <div className="bg-card border border-border rounded-xl p-6 text-center">
              <CheckCircle2
                className="w-7 h-7 text-delivered mx-auto mb-2"
                strokeWidth={1.75}
              />
              <p className="font-semibold text-sm text-foreground">
                No stops in this filter
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                Switch to Delivered or All to review completed stops.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              {groupedStops.map((group) => (
                <section key={group.header} className="flex flex-col gap-2.5">
                  <h2 className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider pt-1">
                    {group.header}
                  </h2>

                  {group.stops.map((stop) => {
                    const isPending =
                      stop.status === "scheduled" ||
                      stop.status === "out_for_delivery";
                    const isDelivered = stop.status === "delivered";
                    const isNotDelivered = stop.status === "not_delivered";
                    const isFirstPending = stop.id === firstPendingStopId;
                    const isBusy =
                      savingOrderId === stop.id || uploadingOrderId === stop.id;
                    const proofUrl =
                      stop.proofImageUrl ?? pendingProofs[stop.id] ?? null;

                    return (
                      <article
                        key={stop.id}
                        className="bg-card border border-border rounded-xl p-4 shadow-card flex flex-col gap-3"
                      >
                        {/* Top Row: Flat Badge + Name + Call */}
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="px-2.5 py-1 rounded-md bg-primary text-primary-foreground font-bold text-sm tabular-nums shrink-0">
                              {formatFlatBadge(stop)}
                            </span>
                            <div className="min-w-0">
                              <div className="font-semibold text-sm text-foreground truncate">
                                {stop.customerName}
                              </div>
                              <div className="text-xs text-muted-foreground tabular-nums">
                                ₹{stop.totalAmount}
                              </div>
                            </div>
                          </div>

                          {stop.customerPhone ? (
                            <a
                              href={`tel:${stop.customerPhone}`}
                              className="w-[44px] h-[44px] rounded-full border border-border bg-background flex items-center justify-center shrink-0"
                              aria-label={`Call ${stop.customerName}`}
                            >
                              <Phone
                                className="w-4 h-4 text-primary"
                                strokeWidth={1.75}
                              />
                            </a>
                          ) : null}
                        </div>

                        {/* Item Chips */}
                        <div className="flex flex-wrap gap-1.5">
                          {stop.items.map((item) => (
                            <span
                              key={item.id}
                              className="px-2.5 py-1 rounded-full bg-muted text-xs font-semibold text-foreground tabular-nums"
                            >
                              {item.quantity}× {item.productName} ({item.unitLabel})
                            </span>
                          ))}
                        </div>

                        {/* Delivery Note Strip */}
                        {stop.deliveryNote ? (
                          <div className="flex items-start gap-2 bg-paused-surface rounded-md px-3 py-2">
                            <StickyNote
                              className="w-3.5 h-3.5 text-accent shrink-0 mt-0.5"
                              strokeWidth={1.75}
                            />
                            <p className="text-xs font-medium text-accent">
                              {stop.deliveryNote}
                            </p>
                          </div>
                        ) : null}

                        {/* Issue Reason Badge */}
                        {isNotDelivered && stop.failureReason ? (
                          <div className="self-start px-2.5 py-1 rounded-full bg-missed-surface text-xs font-semibold text-missed">
                            Issue:{" "}
                            {ISSUE_LABELS[stop.failureReason] ??
                              stop.failureReason}
                          </div>
                        ) : null}

                        {/* Proof Attached Indicator */}
                        {proofUrl ? (
                          <div className="text-xs font-medium text-delivered flex items-center gap-1.5">
                            <CheckCircle2
                              className="w-3.5 h-3.5"
                              strokeWidth={1.75}
                            />
                            Doorstep proof attached
                          </div>
                        ) : null}

                        {/* Action Row */}
                        <div className="flex items-center gap-2 pt-1">
                          {isDelivered ? (
                            <div className="flex-1 min-h-[48px] rounded-md bg-delivered-surface text-delivered font-semibold text-sm flex items-center justify-center gap-1.5">
                              <CheckCircle2
                                className="w-4 h-4"
                                strokeWidth={1.75}
                              />
                              Delivered
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void handleUpdateStatus(stop, "delivered")
                              }
                              className={`flex-1 min-h-[48px] rounded-md font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-50 ${
                                isFirstPending
                                  ? "bg-primary text-primary-foreground"
                                  : "bg-card border border-primary text-primary"
                              }`}
                            >
                              {savingOrderId === stop.id ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                              ) : isNotDelivered ? (
                                "Mark Delivered (Recover)"
                              ) : (
                                "Mark Delivered"
                              )}
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => triggerCameraForStop(stop)}
                            className="w-[48px] h-[48px] rounded-md border border-border bg-card flex items-center justify-center shrink-0 disabled:opacity-50"
                            aria-label="Capture doorstep photo"
                          >
                            {uploadingOrderId === stop.id ? (
                              <Loader2 className="w-4 h-4 animate-spin text-primary" />
                            ) : (
                              <Camera
                                className="w-4 h-4 text-primary"
                                strokeWidth={1.75}
                              />
                            )}
                          </button>

                          {isPending ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setIssueTarget(stop)}
                              className="min-h-[48px] px-3.5 rounded-md border border-border bg-card text-xs font-semibold text-foreground hover:border-missed hover:text-missed shrink-0 disabled:opacity-50"
                            >
                              Issue
                            </button>
                          ) : null}
                        </div>
                      </article>
                    );
                  })}
                </section>
              ))}

              {/* Manual Refresh / Regenerate Footer */}
              <div className="pt-2 pb-4 text-center">
                <button
                  type="button"
                  onClick={() => void handleGenerateSheet()}
                  disabled={generating}
                  className="min-h-[44px] px-4 rounded-md border border-border bg-card text-xs font-semibold text-foreground inline-flex items-center gap-2 disabled:opacity-50"
                >
                  {generating ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
                  )}
                  Sync New Subscriptions for {formatHeaderDate(selectedDate)}
                </button>
              </div>
            </div>
          )}
        </main>
      ) : (
        <main className="flex-1 px-5 pt-6">
          <div className="bg-card border border-border rounded-xl p-6 text-center">
            <h2 className="font-serif text-xl text-foreground mb-1.5 capitalize">
              {activeTab} — Phase 2
            </h2>
            <p className="text-xs text-muted-foreground leading-relaxed">
              {activeTab === "production"
                ? "Nightly 10:00 PM bottling totals & crate prep views arrive in Phase 2."
                : activeTab === "customers"
                  ? "Customer directory, manual cash/UPI ledger credits & passbook entries arrive in Phase 2."
                  : "Monthly liter volume, retention & delivery SLA analytics arrive in Phase 2."}
            </p>
          </div>
        </main>
      )}

      {/* Bottom Nav */}
      <nav
        aria-label="Owner Ops Navigation"
        className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[440px] bg-card border-t border-border z-20 px-3 py-1"
      >
        <div className="grid grid-cols-4">
          {(
            [
              { key: "route", label: "Route", icon: Truck },
              { key: "production", label: "Production", icon: Package },
              { key: "customers", label: "Customers", icon: Users },
              { key: "analytics", label: "Analytics", icon: BarChart3 },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                className={`flex flex-col items-center justify-center min-h-[52px] gap-1 ${
                  active ? "text-primary" : "text-muted-foreground"
                }`}
              >
                <Icon className="w-5 h-5" strokeWidth={1.75} />
                <span className="text-[11px] font-medium">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <IssueBottomSheet
        open={issueTarget !== null}
        stopLabel={issueTarget ? formatFlatBadge(issueTarget) : ""}
        submitting={Boolean(issueTarget && savingOrderId === issueTarget.id)}
        onSelectReason={(reason) => {
          if (issueTarget) {
            void handleUpdateStatus(issueTarget, "not_delivered", reason);
          }
        }}
        onClose={() => setIssueTarget(null)}
      />
    </div>
  );
}
