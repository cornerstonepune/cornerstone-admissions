"use client";

// The numbers above the Admissions board (ADR 0038), in place of upstream's deal values: one slim line, each number's
// yardstick on hover. Stuck is amber when any lead is stuck, and toggles the board's "stuck only" filter.
import type { PipelineStats as Stats } from "@/admissions/lib/pipeline";

const vs = (now: number, before: number, period: string) =>
  now === before ? `same as ${period}` : `${now > before ? "up" : "down"} from ${before} ${period}`;

function Item({ value, label, yardstick }: { value: number; label: string; yardstick: string }) {
  return (
    <span title={yardstick} className="whitespace-nowrap">
      <b className="font-semibold tabular-nums text-foreground">{value}</b> {label}
    </span>
  );
}

export function PipelineStats({
  stats: s,
  visits,
  stuckOnly,
  onToggleStuck,
}: {
  stats: Stats;
  visits: { booked: number; nextWeek: number };
  stuckOnly: boolean;
  onToggleStuck: () => void;
}) {
  return (
    <section
      aria-label="Admissions numbers"
      data-block="PipelineStats"
      className="flex flex-wrap items-center gap-x-[var(--space-2)] gap-y-[var(--space-0)] text-caption text-muted-foreground"
    >
      <button
        type="button"
        aria-pressed={stuckOnly}
        data-alert={s.stuck ? "" : undefined}
        title={`of ${s.open} open; click to ${stuckOnly ? "show all leads" : "show only stuck leads"}`}
        onClick={onToggleStuck}
        className={`whitespace-nowrap rounded-full border px-[var(--space-1)] focus-visible:outline-2 focus-visible:outline-ring ${
          s.stuck
            ? "border-[var(--state-wait)] bg-[var(--state-wait-bg)] text-[var(--state-wait)]"
            : "border-border text-muted-foreground"
        } ${stuckOnly ? "ring-2 ring-[var(--state-wait)]" : ""}`}
      >
        <b className="font-semibold tabular-nums">{s.stuck}</b> stuck
      </button>
      <Item value={s.open} label="open" yardstick="not admitted, lost or dormant" />
      <Item value={s.newThisWeek} label="new this week" yardstick={vs(s.newThisWeek, s.newLastWeek, "the week before")} />
      <Item value={visits.booked} label="visits booked" yardstick={`${visits.nextWeek} in the next 7 days`} />
      <Item value={s.admittedThisMonth} label="admitted this month" yardstick={`${s.admittedLastMonth} in all of last month`} />
      <Item value={s.lostThisMonth} label="lost this month" yardstick={`${s.lostLastMonth} in all of last month`} />
    </section>
  );
}
