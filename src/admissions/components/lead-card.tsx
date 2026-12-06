"use client";

import { Fragment } from "react";
import { isStuck, type LeadSummary } from "@/admissions/lib/pipeline";
import { campusTone, StatusChip } from "./parts";

/** S-lead's lead card on the Admissions board, two dense lines: the child, then grade · campus · parent with the state
 * chip or days in stage, on an edge in its stage's colour. A stuck lead is tinted amber. */
export function LeadCard({
  lead,
  parent,
  stuckAfter,
  stageColour,
  onOpen,
  isOverlay,
}: {
  lead: LeadSummary;
  parent: string | null;
  stuckAfter?: number;
  stageColour?: string;
  onOpen: () => void;
  isOverlay?: boolean;
}) {
  const days = lead.days_in_stage;
  const open = !lead.exit && !lead.admitted_at;
  const stuck = open && isStuck(days, stuckAfter);

  const child = lead.child_name ?? "Child not given yet";
  const facts = [lead.grade, lead.campus?.label, parent].filter(Boolean).join(" · ");
  // grade · campus (in its colour, so campuses differ at a glance) · parent
  const parts = [
    lead.grade,
    lead.campus ? (
      <span className="font-semibold" style={{ color: campusTone(lead.campus.sort_order).color }}>
        {lead.campus.label}
      </span>
    ) : null,
    parent,
  ].filter(Boolean);

  return (
    <button
      type="button"
      data-block="LeadCard"
      data-press
      data-closed={lead.exit ? "" : undefined}
      data-stuck={stuck ? "" : undefined}
      title={facts ? `${child} · ${facts}` : child}
      style={stageColour ? { borderLeftColor: stageColour } : undefined}
      onClick={(e) => {
        if (isOverlay) return;
        e.stopPropagation();
        onOpen();
      }}
      className={`grid w-full min-w-0 rounded-[var(--radius-control)] border border-l-4 border-border px-[var(--space-2)] py-[var(--space-0)] text-left transition-shadow hover:shadow-[var(--shadow-lift)] focus-visible:outline-2 focus-visible:outline-ring ${
        stuck ? "bg-[var(--state-wait-bg)]" : "bg-card"
      } ${lead.exit ? "opacity-70" : ""} ${isOverlay ? "shadow-[var(--shadow-lift)]" : ""}`}
    >
      {/* line 1: the child and the state chip; line 2 keeps the full width for grade · campus · parent */}
      <span className="flex min-w-0 items-center gap-[var(--space-1)]">
        <b className="min-w-0 flex-1 truncate text-label font-semibold">{child}</b>
        {lead.exit === "lost" ? <StatusChip tone="quiet">Lost</StatusChip> : null}
        {lead.exit === "dormant" ? <StatusChip tone="quiet">Dormant</StatusChip> : null}
        {lead.admitted_at ? <StatusChip tone="ok">Admitted</StatusChip> : null}
        {stuck ? (
          // the amber card already says stuck: the chip only carries the days, the word stays for a screen reader
          <StatusChip tone="wait">
            <span className="sr-only">Stuck </span>
            {days} d
          </StatusChip>
        ) : open && days != null ? (
          <span className="shrink-0 text-caption tabular-nums text-muted-foreground">
            {days} d<span className="sr-only"> in stage</span>
          </span>
        ) : null}
      </span>
      <span className="truncate text-caption text-muted-foreground">
        {parts.map((p, i) => (
          <Fragment key={i}>
            {i ? " · " : null}
            {p}
          </Fragment>
        ))}
      </span>
    </button>
  );
}
