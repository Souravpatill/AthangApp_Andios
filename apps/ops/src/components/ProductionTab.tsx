"use client";

import { getTodayIST, getTomorrowIST, parseDateUTC } from "@athang/shared";
import {
  AlertCircle,
  Loader2,
  MapPin,
  Milk,
  Package,
  RefreshCw,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

interface OrderItemRow {
  id: string;
  productId: string;
  quantity: number;
  productName: string;
  category: string;
  unitLabel: string;
}

interface RouteStop {
  id: string;
  zoneName: string;
  items: OrderItemRow[];
}

interface LoadSummaryItem {
  productId: string;
  name: string;
  category: string;
  unitLabel: string;
  totalQuantity: number;
}

interface OrdersResponse {
  date: string;
  loadSummary: LoadSummaryItem[];
  stops: RouteStop[];
}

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

function formatDateLabel(dateStr: string): string {
  const utc = new Date(parseDateUTC(dateStr));
  return `${SHORT_WEEKDAYS[utc.getUTCDay()]} ${utc.getUTCDate()} ${SHORT_MONTHS[utc.getUTCMonth()]}`;
}

function getMilkMlPerUnit(unitLabel: string): number {
  const normalized = unitLabel.trim().toLowerCase();
  if (normalized === "1l") return 1000;
  if (normalized === "500ml") return 500;
  const mlMatch = /^(\d+)\s*ml$/.exec(normalized);
  if (mlMatch) return Number(mlMatch[1]);
  const lMatch = /^(\d+(?:\.\d+)?)\s*l$/.exec(normalized);
  if (lMatch) return Math.round(Number(lMatch[1]) * 1000);
  return 0;
}

function formatLiters(totalMl: number): string {
  const liters = totalMl / 1000;
  return Number.isInteger(liters) ? `${liters} L` : `${liters.toFixed(1)} L`;
}

export function ProductionTab() {
  const todayIST = getTodayIST();
  const tomorrowIST = getTomorrowIST();

  const [selectedDate, setSelectedDate] = useState<string>(tomorrowIST);
  const [data, setData] = useState<OrdersResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadProduction = useCallback(async (targetDate: string) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/admin/orders?date=${encodeURIComponent(targetDate)}`,
        { method: "GET" }
      );
      const body = (await res.json()) as OrdersResponse & { error?: string };
      if (!res.ok) {
        setErrorMsg(body.error ?? "Could not load production summary.");
        return;
      }
      setData(body);
    } catch {
      setErrorMsg("Network error loading production summary.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProduction(selectedDate);
  }, [selectedDate, loadProduction]);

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
        setErrorMsg(body.error ?? "Could not generate sheet.");
        return;
      }
      await loadProduction(selectedDate);
    } catch {
      setErrorMsg("Network error generating sheet.");
    } finally {
      setGenerating(false);
    }
  }

  const { totalMilkMl, milkItems, otherItems, zoneBreakdown } = useMemo(() => {
    const load = data?.loadSummary ?? [];
    const stops = data?.stops ?? [];

    let mlTotal = 0;
    const milkList: LoadSummaryItem[] = [];
    const otherList: LoadSummaryItem[] = [];

    for (const sku of load) {
      if (sku.category === "milk") {
        milkList.push(sku);
        mlTotal += getMilkMlPerUnit(sku.unitLabel) * sku.totalQuantity;
      } else {
        otherList.push(sku);
      }
    }

    const zoneMap = new Map<
      string,
      { zoneName: string; stopCount: number; milkMl: number; packCount: number }
    >();

    for (const stop of stops) {
      const existing = zoneMap.get(stop.zoneName) ?? {
        zoneName: stop.zoneName,
        stopCount: 0,
        milkMl: 0,
        packCount: 0,
      };
      existing.stopCount += 1;

      for (const item of stop.items) {
        existing.packCount += item.quantity;
        if (item.category === "milk") {
          existing.milkMl += getMilkMlPerUnit(item.unitLabel) * item.quantity;
        }
      }

      zoneMap.set(stop.zoneName, existing);
    }

    return {
      totalMilkMl: mlTotal,
      milkItems: milkList,
      otherItems: otherList,
      zoneBreakdown: Array.from(zoneMap.values()),
    };
  }, [data]);

  return (
    <main className="flex-1 px-5 pt-4 flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="font-serif text-xl text-foreground">
            Production & Crate Prep
          </h1>
          <p className="text-xs text-muted-foreground">
            {formatDateLabel(selectedDate)} bottling totals
          </p>
        </div>

        <div className="flex items-center bg-card border border-border rounded-md p-0.5">
          <button
            type="button"
            onClick={() => setSelectedDate(todayIST)}
            className={`px-2.5 py-1.5 rounded text-xs font-semibold min-h-[36px] ${
              selectedDate === todayIST
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground"
            }`}
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => setSelectedDate(tomorrowIST)}
            className={`px-2.5 py-1.5 rounded text-xs font-semibold min-h-[36px] ${
              selectedDate === tomorrowIST
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground"
            }`}
          >
            Tomorrow
          </button>
        </div>
      </div>

      {errorMsg ? (
        <div className="flex items-center gap-2.5 bg-missed-surface border border-missed/20 rounded-md px-3.5 py-3">
          <AlertCircle className="w-4 h-4 text-missed shrink-0" strokeWidth={1.75} />
          <p className="text-xs font-medium text-missed flex-1">{errorMsg}</p>
        </div>
      ) : null}

      {loading ? (
        <div className="flex flex-col gap-3">
          <div className="h-28 bg-muted rounded-xl animate-pulse" />
          <div className="h-32 bg-muted rounded-xl animate-pulse" />
        </div>
      ) : !data || data.stops.length === 0 ? (
        <div className="bg-card border border-border rounded-xl p-6 text-center">
          <Milk className="w-7 h-7 text-primary mx-auto mb-2" strokeWidth={1.75} />
          <p className="font-serif text-lg text-foreground mb-1">
            No orders generated for {formatDateLabel(selectedDate)}
          </p>
          <p className="text-xs text-muted-foreground mb-4">
            Generate the delivery sheet to compute bottling liters and crate counts.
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
      ) : (
        <>
          {/* Total Milk Liters Hero */}
          <div className="bg-primary text-primary-foreground rounded-xl p-5 flex items-center justify-between">
            <div>
              <div className="text-xs uppercase tracking-wider text-primary-foreground/75 font-semibold">
                Total A2 Milk to Bottle
              </div>
              <div className="text-3xl font-bold tabular-nums mt-1">
                {formatLiters(totalMilkMl)}
              </div>
              <div className="text-xs text-primary-foreground/80 mt-1 tabular-nums">
                Across {data.stops.length} scheduled stops
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleGenerateSheet()}
              disabled={generating}
              className="w-[44px] h-[44px] rounded-md bg-delivered flex items-center justify-center"
              aria-label="Sync new subscriptions"
            >
              {generating ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4" strokeWidth={1.75} />
              )}
            </button>
          </div>

          {/* SKU-by-SKU Breakdown */}
          <div className="bg-card border border-border rounded-xl p-4">
            <div className="flex items-center gap-1.5 mb-3">
              <Package className="w-4 h-4 text-primary" strokeWidth={1.75} />
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                SKU Pack Counts
              </h2>
            </div>

            <div className="divide-y divide-border">
              {[...milkItems, ...otherItems].map((sku) => (
                <div
                  key={sku.productId}
                  className="py-2.5 flex items-center justify-between"
                >
                  <div>
                    <div className="text-sm font-semibold text-foreground">
                      {sku.name}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {sku.unitLabel} • {sku.category}
                    </div>
                  </div>
                  <div className="px-3 py-1 rounded-full bg-primary-container text-primary font-bold text-sm tabular-nums">
                    {sku.totalQuantity}×
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Zone Breakdown */}
          <div className="bg-card border border-border rounded-xl p-4 mb-4">
            <div className="flex items-center gap-1.5 mb-3">
              <MapPin className="w-4 h-4 text-accent" strokeWidth={1.75} />
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Zone Breakdown
              </h2>
            </div>

            <div className="divide-y divide-border">
              {zoneBreakdown.map((z) => (
                <div
                  key={z.zoneName}
                  className="py-2.5 flex items-center justify-between"
                >
                  <div>
                    <div className="text-sm font-semibold text-foreground">
                      {z.zoneName}
                    </div>
                    <div className="text-xs text-muted-foreground tabular-nums">
                      {z.stopCount} stops • {z.packCount} packs
                    </div>
                  </div>
                  <div className="text-sm font-bold text-primary tabular-nums">
                    {formatLiters(z.milkMl)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </main>
  );
}
