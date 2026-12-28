"use client";

import type { OrderIssueReason } from "@athang/shared";
import { DoorClosed, Loader2, PackageX, PhoneOff, X } from "lucide-react";

interface IssueBottomSheetProps {
  open: boolean;
  stopLabel: string;
  submitting: boolean;
  onSelectReason: (reason: OrderIssueReason) => void;
  onClose: () => void;
}

const ISSUE_OPTIONS: Array<{
  reason: OrderIssueReason;
  label: string;
  description: string;
  icon: typeof DoorClosed;
}> = [
  {
    reason: "gate_closed",
    label: "Gate closed",
    description: "Society or flat door locked / no milk bag outside",
    icon: DoorClosed,
  },
  {
    reason: "customer_unreachable",
    label: "Customer unreachable",
    description: "No response on call or doorbell",
    icon: PhoneOff,
  },
  {
    reason: "out_of_stock",
    label: "Out of stock",
    description: "Insufficient crate stock for this SKU",
    icon: PackageX,
  },
];

export function IssueBottomSheet({
  open,
  stopLabel,
  submitting,
  onSelectReason,
  onClose,
}: IssueBottomSheetProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 flex items-end justify-center"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Report delivery issue"
    >
      <div
        className="w-full max-w-md bg-card border-t border-border rounded-t-2xl p-5 pb-7"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-1">
          <h2 className="font-serif text-lg text-foreground">
            Delivery Issue • {stopLabel}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="w-[44px] h-[44px] rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground"
            aria-label="Close issue sheet"
          >
            <X className="w-5 h-5" strokeWidth={1.75} />
          </button>
        </div>
        <p className="text-xs text-muted-foreground mb-4">
          No wallet charge will be posted for this stop.
        </p>

        <div className="flex flex-col gap-2.5">
          {ISSUE_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            return (
              <button
                key={opt.reason}
                type="button"
                disabled={submitting}
                onClick={() => onSelectReason(opt.reason)}
                className="w-full min-h-[56px] px-4 py-3 rounded-lg border border-border bg-background hover:border-missed flex items-center gap-3 text-left disabled:opacity-50"
              >
                <div className="w-9 h-9 rounded-full bg-missed-surface flex items-center justify-center shrink-0">
                  {submitting ? (
                    <Loader2 className="w-4 h-4 text-missed animate-spin" />
                  ) : (
                    <Icon className="w-4 h-4 text-missed" strokeWidth={1.75} />
                  )}
                </div>
                <div className="flex-1">
                  <div className="text-sm font-semibold text-foreground">
                    {opt.label}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {opt.description}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
