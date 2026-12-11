"use client";

// S-today (#69, ADR 0043, ADR 0045, ADR 0048): Lakshmi ma'am's day on one screen: today's visits on a strip, then the
// "Do next" list as one table in lanes by what it takes (the console's lane table): reply to parents, calls, emails to
// send, stuck leads to nudge. Each lane shows its first four (still most urgent first) and the rest on demand; the calls
// logged today fold away.
// Choosing a family opens the lead panel (S-lead).
import { useCallback, useEffect, useState } from "react";
import { format } from "date-fns";
import { BellRing, CalendarCheck, Mail, MessageCircleReply, Phone, type LucideIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { LeadPanel } from "./lead-panel";
import { PageHead } from "./page-head";
import { StatusChip, Timeline } from "./parts";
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

const COLS = 4;

function Row({ row, active, onOpen }: { row: NextRow; active: boolean; onOpen: () => void }) {
  return (
    <tr data-selected={active || undefined}>
      <td data-label="Family">
        <div>
          <div>
            <button type="button" onClick={onOpen} data-kind={row.kind} className="text-start font-semibold text-[var(--link)] hover:underline">
              {row.family}
            </button>
          </div>
          {row.parent ? <div className="text-secondary font-normal text-[var(--ink-muted)]">{row.parent}</div> : null}
        </div>
      </td>
      <td data-label="What to do" className="wrap">
        {row.line}
      </td>
      <td data-label="Due" className="state">
        <StatusChip tone={row.late ? "late" : "wait"}>{row.chip ?? `Due ${time(row.dueAt!)}`}</StatusChip>
      </td>
      <td className="act">
        <button type="button" onClick={onOpen} className="b-act" data-action={ACTION[row.verb]}>
          <span className="b-act-i" aria-hidden>
            <VerbIcon verb={row.verb} />
          </span>
          {VERB_WORD[row.verb]}
        </button>
      </td>
    </tr>
  );
}

/** The typed action each lane takes (the console's action kinds): replying and emailing send, calling and nudging take. */
const ACTION: Record<Verb, string> = { Reply: "send", Call: "take", Email: "send", Nudge: "take" };
const VERB_WORD: Record<Verb, string> = { Reply: "Reply", Call: "Call", Email: "Email", Nudge: "Nudge" };
function VerbIcon({ verb }: { verb: Verb }) {
  const Icon = GROUPS.find((g) => g.verb === verb)!.icon;
  return <Icon className="size-4" />;
}

/** One lane of the Do next table: a heading row (what it takes, why, how many), then its families, most urgent first. */
function Group({ group, rows, open, onOpen }: { group: (typeof GROUPS)[number]; rows: NextRow[]; open: string | null; onOpen: (leadId: string) => void }) {
  const [all, setAll] = useState(false);
  const { icon: Icon, kind } = group;
  const shown = all ? rows : rows.slice(0, TOP);
  return (
    <tbody aria-label={group.title} data-group={group.verb}>
      <tr className="b-lane-row">
        <th colSpan={COLS} scope="colgroup" style={{ color: `var(--kind-${kind})` }}>
          <h3>
            <Icon aria-hidden className="size-4" />
            {group.title}
            <span data-count className="font-semibold tabular-nums">{rows.length}</span>
            <span className="b-count">{group.why}</span>
          </h3>
        </th>
      </tr>
      {rows.length ? (
        shown.map((r) => <Row key={r.key} row={r} active={open === r.leadId} onOpen={() => onOpen(r.leadId)} />)
      ) : (
        <tr>
          <td colSpan={COLS} className="b-lane-empty">
            {group.empty}
          </td>
        </tr>
      )}
      {rows.length > TOP ? (
        <tr>
          <td colSpan={COLS} className="b-lane-empty">
            <button type="button" className="font-semibold text-[var(--link)] hover:underline" onClick={() => setAll(!all)}>
              {all ? "Show fewer" : `Show all (${rows.length})`}
            </button>
          </td>
        </tr>
      ) : null}
    </tbody>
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
            <section className="b-sec" aria-labelledby="do-next">
              <div className="b-sec-h">
                <h2 id="do-next">Do next</h2>
                <span className="b-sec-n">{data.next.length}</span>
                <span className="b-sec-why">A parent waiting comes first, then calls, emails, and leads stuck in one stage.</span>
              </div>
              <div className="data-table">
                <table aria-label="Do next" className="grid list">
                  <thead>
                    <tr>
                      <th scope="col">Family</th>
                      <th scope="col">What to do</th>
                      <th scope="col">Due</th>
                      <th scope="col" className="act">
                        <span className="sr-only">Action</span>
                      </th>
                    </tr>
                  </thead>
                  {GROUPS.map((g) => (
                    <Group key={g.verb} group={g} rows={data.next.filter((r) => r.verb === g.verb)} open={open} onOpen={setOpen} />
                  ))}
                </table>
              </div>
            </section>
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
