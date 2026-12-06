"use client";

// The board's filter bar: search, campus, grade, source and stuck only, on the deals already loaded (filterBoard).
import { Search } from "lucide-react";
import { NO_FILTER, type BoardFilter } from "@/admissions/lib/pipeline";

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
  shown,
  total,
}: {
  filter: BoardFilter;
  onChange: (f: BoardFilter) => void;
  options: { campuses: string[]; grades: string[]; sources: string[] };
  shown: number;
  total: number;
}) {
  const set = <K extends keyof BoardFilter>(k: K, v: BoardFilter[K]) => onChange({ ...f, [k]: v });
  const active = f.q.trim() !== "" || f.campus !== "" || f.grade !== "" || f.source !== "" || f.stuckOnly;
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
      <label className={`${control} flex cursor-pointer items-center gap-[var(--space-1)]`}>
        <input type="checkbox" checked={f.stuckOnly} onChange={(e) => set("stuckOnly", e.target.checked)} />
        Stuck only
      </label>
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
