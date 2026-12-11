"use client";

// The admissions dashboard (ADR 0037): what matters this week, in one line, then the numbers with their yardsticks, who
// needs attention (opens the lead panel), the coming visits, the funnel, the campus split, the enquiry trend and what each
// counsellor logged. Reads with the caller's own client, so RLS scopes every row; the WhatsApp overview sits below, closed.
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { format } from "date-fns";

import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { createClient } from "@/lib/supabase/client";
import Link from "./link";
import { LeadPanel } from "./lead-panel";
import { PageHead } from "./page-head";
import { GradeChip, StatusChip, type Tone } from "./parts";
import { Bars, CARD, Columns, Funnel, Section, Skeleton, Tiles } from "./charts";
import { buildDashboard, dashboardWindow, type AttentionRow, type Dashboard, type DashInput } from "@/admissions/lib/dashboard";
import { familyOf } from "@/admissions/lib/today";

const SHOWN = 8;

export function AdmissionsDashboard({ inbox }: { inbox: ReactNode }) {
  const { accountId } = useAuth();
  const [data, setData] = useState<Dashboard | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [showInbox, setShowInbox] = useState(false);

  const load = useCallback(async () => {
    if (!accountId) return;
    setFailed(false);
    const supabase = createClient();
    const now = new Date();
    const w = dashboardWindow(now);
    const iso = (d: Date) => d.toISOString();
    // shortcut: one request per list, so PostgREST's row cap (1000 by default) bounds each; page them past that.
    const [today, leads, visits, calls, moves, members, campuses, funnel] = await Promise.all([
      fetch("/api/admissions/today")
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      supabase
        .from("leads")
        .select("created_at, imported_at, admitted_at, exited_at, campus_id")
        .eq("account_id", accountId)
        .or(`created_at.gte.${iso(w.trendFrom)},admitted_at.gte.${iso(w.lastMonth)},exited_at.gte.${iso(w.weekAgo)},and(exit.is.null,admitted_at.is.null)`),
      supabase
        .from("visits")
        .select("id, lead_id, starts_at, status, campus:admissions_settings(label), lead:leads(child_name, grade)")
        .eq("account_id", accountId)
        .gte("starts_at", iso(w.weekAgo))
        .lt("starts_at", iso(w.nextWeek)),
      supabase.from("lead_activity").select("assigned_to, done_at").eq("account_id", accountId).eq("kind", "call_task").gte("done_at", iso(w.twoWeeksAgo)),
      supabase
        .from("lead_stage_history")
        .select("moved_by, entered_at")
        .eq("account_id", accountId)
        .not("moved_by", "is", null)
        .gte("entered_at", iso(w.weekAgo)),
      supabase.from("profiles").select("user_id, full_name").eq("account_id", accountId),
      supabase.from("admissions_settings").select("id, label").eq("account_id", accountId).eq("kind", "campus"),
      supabase.rpc("admissions_report", {
        p_account_id: accountId,
        p_from: iso(w.funnelFrom),
        p_to: iso(now),
        p_campus_id: null,
      }),
    ]);
    const queries = [leads, visits, calls, moves, members, campuses, funnel];
    if (!today || queries.some((q) => q.error)) {
      console.error("[dashboard] load failed:", queries.find((q) => q.error)?.error ?? "today list");
      return setFailed(true);
    }
    setData(
      buildDashboard(
        {
          today,
          leads: leads.data,
          visits: visits.data,
          calls: calls.data,
          moves: moves.data,
          members: members.data,
          campuses: campuses.data,
          funnel: funnel.data,
        } as unknown as DashInput,
        now,
      ),
    );
  }, [accountId]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the first fetch on mount; state is set after it resolves
    void load();
  }, [load]);

  return (
    <div className="grid min-w-0 gap-[var(--space-4)]">
      <PageHead
        eyebrow={`Admissions · ${format(new Date(), "EEE d MMM")}`}
        title="Dashboard"
        purpose={data?.takeaway ?? "This week in admissions: who needs a call, who is visiting, and how the funnel is moving."}
      />
      {failed ? (
        <div className={`${CARD} grid justify-items-start gap-[var(--space-2)] p-[var(--space-2)]`}>
          <StatusChip tone="late">Couldn&apos;t load the dashboard</StatusChip>
          <p>Check the connection.</p>
          <Button variant="outline" onClick={() => void load()}>
            Try again
          </Button>
        </div>
      ) : !data ? (
        <Skeleton />
      ) : (
        <Loaded d={data} onOpen={setOpen} />
      )}

      <section className="grid gap-[var(--space-2)]">
        <div>
          <Button variant="outline" aria-expanded={showInbox} onClick={() => setShowInbox((v) => !v)}>
            {showInbox ? "Hide WhatsApp inbox stats" : "Show WhatsApp inbox stats"}
          </Button>
        </div>
        {showInbox && inbox}
      </section>
      <LeadPanel leadId={open} onOpenChange={(o) => !o && setOpen(null)} onChanged={load} />
    </div>
  );
}

function Family({ name, onOpen }: { name: string; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="justify-self-start text-start font-semibold text-[var(--link)] underline-offset-2 hover:underline">
      {name}
    </button>
  );
}

const FILTER_STATS = new Set(["Visits next 7 days", "Stuck"]);

type Filter = "all" | AttentionRow["kind"] | "visit";
const FILTERS: readonly { id: Filter; words: string }[] = [
  { id: "all", words: "All" },
  { id: "waiting", words: "Waiting on us" },
  { id: "stuck", words: "Stuck" },
  { id: "unmarked", words: "Visit not marked" },
  { id: "visit", words: "Visit next 7 days" },
];

/** "Aarav (Nursery)" -> child and grade, so the grade gets its own column and stage chip (one fact per column). */
const split = (family: string) => {
  const m = /^(.*) \(([^()]+)\)$/.exec(family);
  return m ? { child: m[1], grade: m[2] } : { child: family, grade: "" };
};
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const RANK: Record<Tone, number> = { late: 0, wait: 1, quiet: 2, ok: 3 };

/** One row per family to act on or expecting a visit: the attention list and the coming visits in one table, red first. */
type FamilyRow = {
  key: string;
  leadId: string;
  family: string;
  kind: Filter;
  chip?: string;
  tone?: Tone;
  why: string;
  parent?: string;
  visit?: string;
  campus?: string;
};

function familyRows(d: Dashboard): FamilyRow[] {
  const visitOf = new Map(d.upcoming.map((v) => [v.lead_id, v]));
  const rows: FamilyRow[] = d.attention.map((a) => {
    const v = visitOf.get(a.leadId);
    return {
      key: a.key,
      leadId: a.leadId,
      family: a.family,
      kind: a.kind,
      chip: a.chip,
      tone: a.tone,
      why: a.why,
      parent: a.parent,
      visit: v?.starts_at,
      campus: v?.campus?.label,
    };
  });
  const listed = new Set(rows.map((r) => r.leadId));
  for (const v of d.upcoming)
    if (!listed.has(v.lead_id))
      rows.push({
        key: `u-${v.id}`,
        leadId: v.lead_id,
        family: familyOf(v.lead),
        kind: "visit",
        tone: "ok",
        chip: "Visit booked",
        why: "Coming for a visit",
        visit: v.starts_at,
        campus: v.campus?.label,
      });
  return rows.sort((a, b) => RANK[a.tone ?? "ok"] - RANK[b.tone ?? "ok"]);
}

function Loaded({ d, onOpen }: { d: Dashboard; onOpen: (leadId: string) => void }) {
  const [filter, setFilter] = useState<Filter>("all");
  const rows = familyRows(d);
  const count = (f: Filter) => (f === "all" ? rows.length : f === "visit" ? rows.filter((r) => r.visit).length : rows.filter((r) => r.kind === f).length);
  const shown = rows.filter((r) => filter === "all" || (filter === "visit" ? r.visit : r.kind === filter));
  return (
    <>
      {/* Figures that are not already a filter below (Stuck and Visits next 7 days are), as one compact row (console /fees). */}
      <Tiles stats={d.stats.filter((s) => !FILTER_STATS.has(s.label))} />

      <section className="b-sec" aria-labelledby="families-h">
        <div className="b-sec-h">
          <h2 id="families-h">Families to act on</h2>
          <span className="b-sec-n">{rows.length}</span>
          <span className="b-sec-why">Red has waited 2 days or more. Pick a family to open its card.</span>
        </div>
        <div className="mb-[var(--space-2)] flex flex-wrap items-center gap-[var(--space-2)]">
          <div className="b-seg" role="group" aria-label="Show">
            {FILTERS.filter((f) => f.id === "all" || count(f.id) > 0).map((f) => (
              <button key={f.id} type="button" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
                {f.words} <b>{count(f.id)}</b>
              </button>
            ))}
          </div>
        </div>
        {shown.length ? (
          <div className="data-table">
            <table aria-label="Families to act on" className="list grid">
              <thead>
                <tr>
                  <th scope="col">Child</th>
                  <th scope="col">Grade</th>
                  <th scope="col">State</th>
                  <th scope="col">Why</th>
                  <th scope="col">Visit</th>
                </tr>
              </thead>
              <tbody>
                {shown.slice(0, SHOWN * 3).map((r) => {
                  const { child, grade } = split(r.family);
                  return (
                    <tr key={r.key}>
                      <td>
                        <div>
                          <div>
                            <Family name={child} onOpen={() => onOpen(r.leadId)} />
                          </div>
                          {r.parent ? <div className="text-meta font-normal text-[var(--ink-muted)]">{r.parent}</div> : null}
                        </div>
                      </td>
                      <td data-label="Grade">{grade ? <GradeChip grade={grade} /> : "—"}</td>
                      <td data-label="State" className="state">
                        {r.chip && r.tone ? <StatusChip tone={r.tone}>{r.chip}</StatusChip> : null}
                      </td>
                      <td data-label="Why" className="wrap">
                        {upper(r.why)}
                      </td>
                      <td data-label="Visit" className="date" data-empty={r.visit ? undefined : ""}>
                        {r.visit ? `${format(new Date(r.visit), "EEE d MMM, HH:mm")}${r.campus ? ` · ${r.campus}` : ""}` : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p data-block="EmptyState" className="text-[var(--ink-muted)]">
            Nothing needs attention: no family waiting, nothing stuck, no visit this week.
          </p>
        )}
        {shown.length > SHOWN * 3 ? (
          <p className="mt-[var(--space-1)]">
            <Link href="/today" className="text-[var(--link)]">
              {shown.length - SHOWN * 3} more on Today
            </Link>
          </p>
        ) : null}
      </section>

      <Section title="Funnel" meta="leads of the last 90 days · bar = share of all leads" take={d.funnel.funnelTake}>
        <Funnel stages={d.funnel.funnel} worst={d.funnel.worst} leads={d.funnel.leads} rates={d.funnel.rates} />
        <Link href="/report" className="text-label text-[var(--link)]">
          Full report by period, source, grade and campus
        </Link>
      </Section>

      <Section title="Enquiries per week" meta="last 12 weeks · new enquiries, not imported" take={d.trendTake}>
        <Columns
          label="New enquiries per week"
          peak={d.peak}
          cols={d.weeks.map((w) => ({
            key: w.start.toISOString(),
            label: format(w.start, "d/M"),
            a: w.n,
          }))}
          legend="Each column is a week, labelled by the day it starts; the busiest week is in teal, the last one is this week."
        />
      </Section>

      <Section title="Campus split" meta="this week · open now · this month" take={d.campusTake}>
        <div className="data-table w-fit max-w-full">
          <table aria-label="Campus split" className="list grid">
            <thead>
              <tr>
                <th scope="col">Campus</th>
                <th scope="col" className="num">
                  New, 7 days
                </th>
                <th scope="col" className="num">
                  7 days before
                </th>
                <th scope="col" className="num">
                  Open leads
                </th>
                <th scope="col" className="num">
                  Visits, next 7 days
                </th>
                <th scope="col" className="num">
                  Admitted this month
                </th>
              </tr>
            </thead>
            <tbody>
              {d.campuses.map((c) => (
                <tr key={c.label}>
                  <td className="font-semibold">{c.label}</td>
                  <td data-label="New, 7 days" className="num">
                    {c.fresh}
                  </td>
                  <td data-label="7 days before" className="num">
                    {c.before}
                  </td>
                  <td data-label="Open leads" className="num">
                    {c.open}
                  </td>
                  <td data-label="Visits, next 7 days" className="num">
                    {c.visits}
                  </td>
                  <td data-label="Admitted this month" className="num">
                    {c.admitted}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="Counsellors, last 7 days" meta="calls logged and stage moves · least first" take={d.teamTake}>
        <Bars
          empty="No members yet."
          rows={d.team.map((m) => ({
            key: m.id,
            label: m.name,
            n: m.calls + m.moves,
            value: `${m.calls} ${m.calls === 1 ? "call" : "calls"} · ${m.moves} ${m.moves === 1 ? "move" : "moves"}`,
            mark: m.calls + m.moves ? undefined : { tone: "quiet" as const, words: "Nothing logged" },
          }))}
        />
      </Section>
    </>
  );
}
