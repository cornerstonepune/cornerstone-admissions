"use client";

// The board's filter bar: search, campus, grade and source, then the time-in-stage tags with their counts (Stuck past
// its stage's limit, 7+ days, 2+ weeks, 1+ month), on the deals already loaded (filterBoard). The console's pattern:
// the summary IS the filter tags (ADR 0048, ADR 0053).
import { Search } from "lucide-react";
import { AGE_TAGS, NO_FILTER, type BoardFilter } from "@/admissions/lib/pipeline";
import { Count } from "./parts";

const control =
  "h-9 rounded-[var(--radius-control)] border border-input bg-background px-[var(--space-1)] text-label font-normal text-foreground";

function Pick({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (v: string) => void;
}) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={control}>
      <option value="">Any {label.toLowerCase()}</option>
      {options.map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
    </select>
  );
}

export function PipelineFilters({
  filter: f,
  onChange,
  options,
  counts,
  shown,
  total,
}: {
  filter: BoardFilter;
  onChange: (f: BoardFilter) => void;
  options: { campuses: string[]; grades: string[]; sources: string[] };
  /** How many leads each tag would show with the other filters as they are. */
  counts: { all: number; stuck: number; byDays: Record<number, number>; daycare: number };
  shown: number;
  total: number;
}) {
  const set = <K extends keyof BoardFilter>(k: K, v: BoardFilter[K]) => onChange({ ...f, [k]: v });
  const active = f.q.trim() !== "" || f.campus !== "" || f.grade !== "" || f.source !== "" || f.stuckOnly || f.minDays > 0 || f.daycare;
  return (
    <div role="search" data-block="PipelineFilters" className="flex flex-wrap items-center gap-[var(--space-1)]">
      <label className="relative w-full sm:w-56">
        <span className="sr-only">Search leads</span>
        <Search aria-hidden className="pointer-events-none absolute left-2 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          type="search"
          value={f.q}
          onChange={(e) => set("q", e.target.value)}
          placeholder="Child, parent or phone"
          className={`${control} w-full pl-8`}
        />
      </label>
      <Pick label="Campus" value={f.campus} options={options.campuses} onChange={(v) => set("campus", v)} />
      <Pick label="Grade" value={f.grade} options={options.grades} onChange={(v) => set("grade", v)} />
      <Pick label="Source" value={f.source} options={options.sources} onChange={(v) => set("source", v)} />
      <div className="b-seg" role="group" aria-label="Time in stage">
        <button type="button" aria-pressed={!f.stuckOnly && !f.minDays} onClick={() => onChange({ ...f, stuckOnly: false, minDays: 0 })}>
          All <Count n={counts.all} />
        </button>
        <button
          type="button"
          aria-pressed={f.stuckOnly}
          title="Past the days set for its stage in Settings"
          onClick={() => onChange({ ...f, stuckOnly: !f.stuckOnly, minDays: 0 })}
        >
          Stuck <Count n={counts.stuck} tone="wait" />
        </button>
        {AGE_TAGS.map((a) => (
          <button
            key={a.days}
            type="button"
            aria-pressed={f.minDays === a.days}
            title={`Open leads ${a.days} days or more in their stage`}
            onClick={() => onChange({ ...f, stuckOnly: false, minDays: f.minDays === a.days ? 0 : a.days })}
          >
            {a.words} <Count n={counts.byDays[a.days] ?? 0} tone={a.tone} />
          </button>
        ))}
      </div>
      <div className="b-seg" role="group" aria-label="Daycare">
        <button type="button" aria-pressed={f.daycare} title="Families who also want daycare" onClick={() => set("daycare", !f.daycare)}>
          With daycare <Count n={counts.daycare} />
        </button>
      </div>
      <span className="flex items-center gap-[var(--space-1)] text-caption text-muted-foreground" aria-live="polite">
        {active ? (
          <>
            Showing {shown} of {total}
            <button
              type="button"
              onClick={() => onChange(NO_FILTER)}
              className="text-primary underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
            >
              Clear
            </button>
          </>
        ) : null}
      </span>
    </div>
  );
}
