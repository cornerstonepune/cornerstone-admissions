"use client";

// S-today (#69, ADR 0043): Lakshmi ma'am's day on one screen — one ranked "Do next" list (reply, call, email, nudge; the
// top five, the rest on demand), today's visits on one line, and the calls logged today folded away. Choosing a family
// opens the lead panel (S-lead).
import { useCallback, useEffect, useState } from "react";
import { format } from "date-fns";
import { BellRing, Mail, MessageCircleReply, Phone, type LucideIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { LeadPanel } from "./lead-panel";
import { PageHead } from "./page-head";
import { StatusChip, Timeline } from "./parts";
import { familyOf, type NextRow, type Today, type Verb } from "@/admissions/lib/today";

const time = (iso: string) => format(new Date(iso), "HH:mm");
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const CARD = "rounded-[var(--radius-card)] bg-[var(--panel)] shadow-[var(--shadow-card)]";
const TOP = 5;
const ICON: Record<Verb, LucideIcon> = { Reply: MessageCircleReply, Call: Phone, Email: Mail, Nudge: BellRing };

function Row({ row, active, onOpen }: { row: NextRow; active: boolean; onOpen: () => void }) {
  const Icon = ICON[row.verb];
  return (
    <li className="border-b border-[var(--line)] last:border-b-0">
      <button
        type="button"
        onClick={onOpen}
        data-kind={row.kind}
        className={`flex w-full items-center gap-[var(--space-2)] px-[var(--space-3)] py-[var(--space-2)] text-start hover:bg-[var(--surface)] ${active ? "bg-[var(--action-soft)]" : ""}`}
      >
        <span className="flex w-20 shrink-0 items-center gap-[var(--space-1)] text-label font-semibold text-[var(--link)]">
          <Icon aria-hidden className="size-4 shrink-0" />
          {row.verb}
        </span>
        <span className="grid min-w-0 flex-1">
          <span className="truncate text-label">
            <span className="font-semibold">{row.family}</span>
            {row.parent ? <span className="text-[var(--ink-muted)]"> · {row.parent}</span> : null}
          </span>
          <span className="truncate text-caption text-[var(--ink-muted)]">{row.line}</span>
        </span>
        <StatusChip tone={row.late ? "late" : "wait"}>{row.chip ?? `Due ${time(row.dueAt!)}`}</StatusChip>
      </button>
    </li>
  );
}

export function TodayScreen() {
  const [data, setData] = useState<Today | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [all, setAll] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    const res = await fetch("/api/admissions/today").catch(() => null);
    if (!res?.ok) return setFailed(true);
    setData(await res.json());
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the first fetch on mount; state is set after it resolves
    void load();
  }, [load]);

  const rows = data ? (all ? data.next : data.next.slice(0, TOP)) : [];
  return (
    <div className="grid content-start gap-[var(--space-3)] p-[var(--space-4)]">
      <PageHead
        eyebrow={`Calls · ${format(new Date(), "EEE d MMM")}`}
        title="Today"
        purpose={`${format(new Date(), "EEE d MMM")} · the families to act on now, most urgent first.`}
      />

      {failed ? (
        <div className={`${CARD} grid justify-items-start gap-[var(--space-2)] p-[var(--space-card)]`}>
          <StatusChip tone="late">Couldn&apos;t load today&apos;s list</StatusChip>
          <p>Check the connection.</p>
          <Button variant="outline" onClick={load}>
            Try again
          </Button>
        </div>
      ) : !data ? (
        <div aria-busy className="grid gap-[var(--space-2)]">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className="block h-[var(--space-4)] rounded-[var(--radius-small)] bg-[var(--surface)]" />
          ))}
        </div>
      ) : (
        <>
          <div className="grid gap-[var(--space-1)] text-label text-[var(--ink-muted)]">
            <p data-summary>
              {data.next.length} to do · {plural(data.visits.length, "visit")} today · {data.done.length} done
            </p>
            {data.visits.length ? (
              <ul aria-label="Visits today" className="m-0 flex list-none flex-wrap gap-x-[var(--space-3)] gap-y-[var(--space-1)] p-0">
                {data.visits.map((v) => (
                  <li key={v.id} className="flex items-baseline gap-[var(--space-1)]">
                    <span className="font-semibold tabular-nums text-[var(--ink)]">{time(v.starts_at)}</span>
                    <button type="button" onClick={() => setOpen(v.lead_id)} className="text-[var(--link)] underline-offset-2 hover:underline">
                      {familyOf(v.lead)}
                    </button>
                    {v.campus ? <span className="text-caption">{v.campus.label}</span> : null}
                    {v.status === "visited" ? <span className="text-caption">· visited</span> : null}
                    {v.status === "no_show" ? <span className="text-caption text-[var(--state-late)]">· no-show</span> : null}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          <section aria-label="Do next" className="grid gap-[var(--space-2)]">
            {data.next.length ? (
              <>
                <ul className={`${CARD} m-0 grid list-none overflow-hidden p-0`}>
                  {rows.map((r) => (
                    <Row key={r.key} row={r} active={open === r.leadId} onOpen={() => setOpen(r.leadId)} />
                  ))}
                </ul>
                {data.next.length > TOP ? (
                  <Button variant="ghost" size="sm" className="justify-self-start" onClick={() => setAll(!all)}>
                    {all ? "Show fewer" : `Show all (${data.next.length})`}
                  </Button>
                ) : null}
              </>
            ) : (
              <p data-block="EmptyState" className="text-label text-[var(--ink-muted)]">
                Nothing waiting. New enquiries will show here.
              </p>
            )}
          </section>

          {data.done.length ? (
            <details className="text-label">
              <summary className="cursor-pointer text-[var(--ink-muted)]">{data.done.length} done today</summary>
              <div className={`${CARD} mt-[var(--space-2)] px-[var(--space-card)]`}>
                <Timeline
                  entries={data.done.map((d) => ({
                    key: d.id,
                    kind: "note",
                    icon: Phone,
                    title: `${d.family} · ${d.outcome ?? "Called"}`,
                    line: d.notes ?? undefined,
                    when: time(d.doneAt),
                  }))}
                />
              </div>
            </details>
          ) : null}
        </>
      )}

      <LeadPanel leadId={open} onOpenChange={(o) => !o && setOpen(null)} onChanged={load} />
    </div>
  );
}
