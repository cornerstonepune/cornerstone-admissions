"use client";

import { format } from "date-fns";
import { isStuck, type LeadSummary } from "@/admissions/lib/pipeline";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Icon } from "./icons";
import { campusTone, GradeChip, StatusChip } from "./parts";

/** S-lead's lead card on the Admissions board (ADR 0048 addendum). It shows only what fits whole: the child's name (up
 * to two lines, never cut), then the grade chip, the campus in its colour and the days in stage (amber when stuck).
 * Everything else (parent, source, dates, the stuck limit) sits behind the (i), formatted, in the same colours.
 * The card stays white; colour goes on the state. The admitted column needs no "Admitted" chip: the column says it. */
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
  const named = Boolean(lead.child_name?.trim());
  const child = named ? lead.child_name!.trim() : parent ? `${parent}'s child` : "Name not given";

  const state =
    lead.exit === "lost" ? (
      <StatusChip tone="quiet">Lost</StatusChip>
    ) : lead.exit === "dormant" ? (
      <StatusChip tone="quiet">Dormant</StatusChip>
    ) : stuck ? (
      <StatusChip tone="wait">{days} d</StatusChip>
    ) : open && days != null ? (
      <span className="text-caption tabular-nums text-muted-foreground">{days} d</span>
    ) : null;

  return (
    <div
      data-block="LeadCard"
      data-closed={lead.exit ? "" : undefined}
      data-stuck={stuck ? "" : undefined}
      style={stageColour ? { borderLeftColor: stageColour } : undefined}
      className={`relative grid w-full min-w-0 rounded-[var(--radius-control)] border border-l-4 border-border bg-card transition-shadow hover:shadow-[var(--shadow-lift)] ${lead.exit ? "opacity-70" : ""} ${isOverlay ? "shadow-[var(--shadow-lift)]" : ""}`}
    >
      <button
        type="button"
        data-press
        aria-label={`Open ${child}`}
        onClick={(e) => {
          if (isOverlay) return;
          e.stopPropagation();
          onOpen();
        }}
        className="grid min-w-0 gap-[var(--space-0)] rounded-[var(--radius-control)] py-[var(--space-1)] pl-[var(--space-2)] pr-[var(--space-5)] text-left focus-visible:outline-2 focus-visible:outline-ring"
      >
        <b className={`line-clamp-2 text-body font-semibold [overflow-wrap:anywhere] ${named ? "" : "font-normal italic text-muted-foreground"}`}>{child}</b>
        <span className="flex min-w-0 flex-wrap items-center gap-x-[var(--space-1)] gap-y-[var(--space-0)] text-meta">
          {lead.grade ? <GradeChip grade={lead.grade} /> : null}
          {lead.daycare ? <span className="b-gchip" data-stage="early">+ Daycare</span> : null}
          {lead.campus ? (
            <span className="font-semibold" style={{ color: campusTone(lead.campus.sort_order).color }}>
              {lead.campus.label}
            </span>
          ) : null}
          {state ? <span className="ms-auto">{state}</span> : null}
        </span>
      </button>
      {isOverlay ? null : <LeadDetails lead={lead} child={child} parent={parent} stuck={stuck} stuckAfter={stuckAfter} state={state} />}
    </div>
  );
}

/** The (i): every fact about the lead, one per line, in the board's colours. */
function LeadDetails({
  lead,
  child,
  parent,
  stuck,
  stuckAfter,
  state,
}: {
  lead: LeadSummary;
  child: string;
  parent: string | null;
  stuck: boolean;
  stuckAfter?: number;
  state: React.ReactNode;
}) {
  const days = lead.days_in_stage;
  const rows: [string, React.ReactNode][] = [
    ["Grade", lead.grade ? <GradeChip grade={lead.grade} /> : "Not given"],
    ["Daycare", lead.daycare ? "Yes" : "No"],
    [
      "Campus",
      lead.campus ? (
        <span className="font-semibold" style={{ color: campusTone(lead.campus.sort_order).color }}>
          {lead.campus.label}
        </span>
      ) : (
        "Not given"
      ),
    ],
    ["Parent", parent ?? "Not given"],
    ["Source", lead.source?.label ?? "Not given"],
    [
      "In this stage",
      lead.admitted_at ? (
        <StatusChip tone="ok">Admitted {format(new Date(lead.admitted_at), "d MMM yyyy")}</StatusChip>
      ) : stuck ? (
        <StatusChip tone="wait">
          Stuck {days} d · limit {stuckAfter} d
        </StatusChip>
      ) : days != null ? (
        `${days} ${days === 1 ? "day" : "days"}`
      ) : (
        state ?? "—"
      ),
    ],
    ["Enquired", format(new Date(lead.created_at), "d MMM yyyy")],
  ];
  if (lead.imported_at) rows.push(["Came from", "the old sheet"]);
  if (lead.exited_at) rows.push([lead.exit === "dormant" ? "Dormant since" : "Lost on", format(new Date(lead.exited_at), "d MMM yyyy")]);

  return (
    <Popover>
      <PopoverTrigger
        aria-label={`Details of ${child}`}
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
        className="absolute right-[var(--space-0)] top-[var(--space-0)] grid size-[var(--space-5)] place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
      >
        <Icon name="details" size={16} />
      </PopoverTrigger>
      <PopoverContent align="start" side="right" className="w-[calc(var(--space-7)*6)] gap-[var(--space-2)]">
        <p className="text-body font-semibold">{child}</p>
        <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-[var(--space-3)] gap-y-[var(--space-1)] text-meta">
          {rows.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="m-0 min-w-0 [overflow-wrap:anywhere]">{v}</dd>
            </div>
          ))}
        </dl>
      </PopoverContent>
    </Popover>
  );
}
