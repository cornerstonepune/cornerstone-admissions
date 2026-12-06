"use client";

// S-today (#69, ADR 0043, ADR 0045): Lakshmi ma'am's day on one screen, without scrolling: today's visits on a strip, then
// the "Do next" list split by what it takes, side by side: reply to parents, calls, emails to send, stuck leads to nudge.
// Each card shows its first four (still most urgent first) and the rest on demand; the calls logged today fold away.
// Choosing a family opens the lead panel (S-lead).
import { useCallback, useEffect, useState } from "react";
import { format } from "date-fns";
import { BellRing, CalendarCheck, Mail, MessageCircleReply, Phone, type LucideIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { LeadPanel } from "./lead-panel";
import { PageHead } from "./page-head";
import { StatusChip, StatusNote, Timeline } from "./parts";
import { familyOf, type NextRow, type Today, type Verb } from "@/admissions/lib/today";

const time = (iso: string) => format(new Date(iso), "HH:mm");
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const CARD = "rounded-[var(--radius-card)] bg-[var(--panel)] shadow-[var(--shadow-card)]";
const TOP = 4;

/** The four cards, in the order the day should go: a parent waiting beats a call, a call beats an email, stuck comes last. */
const GROUPS: readonly { verb: Verb; title: string; why: string; empty: string; icon: LucideIcon; kind: string }[] = [
  { verb: "Reply", title: "Reply to parents", why: "wrote to us, no answer yet", empty: "No parent waiting.", icon: MessageCircleReply, kind: "assessment" },
  { verb: "Call", title: "Calls", why: "new leads and calls due", empty: "No call due.", icon: Phone, kind: "child" },
  { verb: "Email", title: "Emails to send", why: "tasks that say email or send", empty: "Nothing to send.", icon: Mail, kind: "activity" },
  { verb: "Nudge", title: "Stuck", why: "too long in one stage", empty: "Nothing stuck.", icon: BellRing, kind: "objective" },
];

function Row({ row, active, onOpen }: { row: NextRow; active: boolean; onOpen: () => void }) {
  return (
    <li className="border-b border-[var(--line)] last:border-b-0">
      <button
        type="button"
        onClick={onOpen}
        data-kind={row.kind}
        className={`grid w-full grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-[var(--space-2)] px-[var(--space-2)] py-[var(--space-1)] text-start hover:bg-[var(--surface)] ${active ? "bg-[var(--action-soft)]" : ""}`}
      >
        <span className="truncate text-label font-semibold">{row.family}</span>
        <span className="whitespace-nowrap">
          <StatusNote tone={row.late ? "late" : "wait"}>{row.chip ?? `Due ${time(row.dueAt!)}`}</StatusNote>
        </span>
        <span className="col-span-2 truncate text-caption text-[var(--ink-muted)]">
          {row.parent ? `${row.parent} · ` : null}
          {row.line}
        </span>
      </button>
    </li>
  );
}

function Group({ group, rows, open, onOpen }: { group: (typeof GROUPS)[number]; rows: NextRow[]; open: string | null; onOpen: (leadId: string) => void }) {
  const [all, setAll] = useState(false);
  const { icon: Icon, kind } = group;
  const shown = all ? rows : rows.slice(0, TOP);
  return (
    <section aria-label={group.title} data-group={group.verb} className={`${CARD} grid min-w-0 content-start overflow-hidden`}>
      <header className="flex items-center gap-[var(--space-2)] border-b border-[var(--line)] px-[var(--space-2)] py-[var(--space-2)]">
        <span
          aria-hidden
          style={{ color: `var(--kind-${kind})`, background: `var(--kind-${kind}-bg)` }}
          className="grid size-[var(--space-4)] shrink-0 place-items-center rounded-[var(--radius-control)]"
        >
          <Icon className="size-4" />
        </span>
        <span className="grid min-w-0 flex-1">
          <h2 className="truncate text-label font-semibold text-[var(--ink)]">{group.title}</h2>
          <span className="truncate text-caption text-[var(--ink-muted)]">{group.why}</span>
        </span>
        <span data-count style={{ color: rows.length ? `var(--kind-${kind})` : undefined }} className="text-title-section font-semibold tabular-nums text-[var(--ink-muted)]">
          {rows.length}
        </span>
      </header>
      {rows.length ? (
        <ul className="m-0 grid list-none p-0">
          {shown.map((r) => (
            <Row key={r.key} row={r} active={open === r.leadId} onOpen={() => onOpen(r.leadId)} />
          ))}
        </ul>
      ) : (
        <p className="px-[var(--space-2)] py-[var(--space-2)] text-caption text-[var(--ink-muted)]">{group.empty}</p>
      )}
      {rows.length > TOP ? (
        <Button variant="ghost" size="sm" className="m-[var(--space-1)] justify-self-start" onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show all (${rows.length})`}
        </Button>
      ) : null}
    </section>
  );
}

export function TodayScreen() {
  const [data, setData] = useState<Today | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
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

  const today = format(new Date(), "EEE d MMM");
  return (
    <div className="grid content-start gap-[var(--space-3)]">
      <PageHead
        eyebrow={`Calls · ${today}`}
        title="Today"
        purpose={data ? `${today} · ${data.next.length} to do · ${plural(data.visits.length, "visit")} today · ${data.done.length} done` : today}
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
          {data.visits.length ? (
            <section aria-label="Visits today" className="flex flex-wrap items-center gap-[var(--space-1)] text-label">
              <span className="flex items-center gap-[var(--space-1)] font-semibold text-[var(--kind-period)]">
                <CalendarCheck aria-hidden className="size-4" />
                Visits today
              </span>
              {data.visits.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setOpen(v.lead_id)}
                  className="flex items-baseline gap-[var(--space-1)] rounded-[var(--radius-pill)] bg-[var(--kind-period-bg)] px-[var(--space-2)] py-[var(--space-0)] text-[var(--kind-period)] hover:underline"
                >
                  <span className="font-semibold tabular-nums">{time(v.starts_at)}</span>
                  <span>{familyOf(v.lead)}</span>
                  {v.campus ? <span className="text-caption">· {v.campus.label}</span> : null}
                  {v.status === "visited" ? <span className="text-caption">· visited</span> : null}
                  {v.status === "no_show" ? <span className="text-caption text-[var(--state-late)]">· no-show</span> : null}
                </button>
              ))}
            </section>
          ) : null}

          {data.next.length ? (
            <div aria-label="Do next" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,calc(var(--space-7)*2.5)),1fr))] items-stretch gap-[var(--space-2)]">
              {GROUPS.map((g) => (
                <Group key={g.verb} group={g} rows={data.next.filter((r) => r.verb === g.verb)} open={open} onOpen={setOpen} />
              ))}
            </div>
          ) : (
            <p data-block="EmptyState" className="text-label text-[var(--ink-muted)]">
              Nothing waiting. New enquiries will show here.
            </p>
          )}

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
