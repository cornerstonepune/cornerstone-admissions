"use client";

// The numbers above the Admissions board (ADR 0038), in place of upstream's deal values: one slim line, each number's
// yardstick on hover. Stuck and time in stage are filter tags on the filter bar (ADR 0053), not a number here.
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
}: {
  stats: Stats;
  visits: { booked: number; nextWeek: number };
}) {
  return (
    <section
      aria-label="Admissions numbers"
      data-block="PipelineStats"
      className="flex flex-wrap items-center gap-x-[var(--space-2)] gap-y-[var(--space-0)] text-caption text-muted-foreground"
    >
      <Item value={s.open} label="open" yardstick="not admitted, lost or dormant" />
      <Item value={s.newThisWeek} label="new this week" yardstick={vs(s.newThisWeek, s.newLastWeek, "the week before")} />
      <Item value={visits.booked} label="visits booked" yardstick={`${visits.nextWeek} in the next 7 days`} />
      <Item value={s.admittedThisMonth} label="admitted this month" yardstick={`${s.admittedLastMonth} in all of last month`} />
      <Item value={s.lostThisMonth} label="lost this month" yardstick={`${s.lostLastMonth} in all of last month`} />
    </section>
  );
}
