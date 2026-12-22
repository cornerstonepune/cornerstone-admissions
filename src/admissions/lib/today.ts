// The Today list (S-today, #69, ADR 0028, ADR 0043): who to call, who visits, who is stuck, and the one ranked "Do next"
// list the screen shows. Pure: the API route reads the rows with the caller's RLS client and this turns them into the
// lists, worst first. "Today" is the day in India.
import { gradeLabel } from "./grades";
import { MEETING_KINDS, type MeetingKind } from "./meetings";
import { isStuck, stuckAfterByStage, type AlertSetting } from "./pipeline";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const IST = 5.5 * HOUR; // India keeps one offset all year

/** Start and end (ms) of the India calendar day `now` falls in. */
export function dayBounds(now: Date): { start: number; end: number } {
  const start = Math.floor((now.getTime() + IST) / DAY) * DAY - IST;
  return { start, end: start + DAY };
}

type Conversation = { last_inbound_at: string | null; last_reply_at: string | null };

/** An open lead, with what the untouched and stuck checks need. */
export interface OpenLead {
  id: string;
  child_name: string | null;
  grade: string | null;
  created_at: string;
  imported_at?: string | null; // set when the lead came from the old enquiry sheet (migration 117)
  days_in_stage: number | null;
  deal: { stage_id: string } | null;
  contact: { name: string | null; conversations: Conversation[] } | null;
  lead_stage_history: { entered_at: string; moved_by: string | null }[];
  lead_activity: { kind: string; done_at: string | null }[];
}

type LeadName = { child_name: string | null; grade: string | null } | null;

export interface CallTask {
  id: string;
  lead_id: string;
  due_at: string;
  done_at: string | null;
  outcome: string | null;
  notes: string | null;
  created_at?: string;
  created_by?: string | null; // null: a rule or a missed booking made it, not a person
  rule: { label: string } | null;
  lead: LeadName;
}

export interface VisitRow {
  id: string;
  lead_id: string;
  starts_at: string;
  status: string;
  kind?: MeetingKind;
  created_at?: string;
  created_by?: string | null; // null: the family booked it on Cal.com
  campus: { label: string } | null;
  lead: LeadName;
}

export interface TodayInput {
  leads: OpenLead[];
  tasks: CallTask[];
  visits: VisitRow[];
  alerts: AlertSetting[];
  stages: { id: string; name: string }[];
}

export interface CallRow {
  leadId: string;
  key: string;
  /** untouched (red), overdue (red: due before today), due (amber: due today). */
  why: "untouched" | "overdue" | "due";
  hours?: number; // untouched for this many hours
  dueAt?: string;
  family: string;
  parent: string;
  stage: string;
  reason: string;
  lastContact: string | null;
}

export interface StuckRow {
  leadId: string;
  family: string;
  stage: string;
  days: number;
  limit: number;
}

export interface DoneRow {
  id: string;
  leadId: string;
  family: string;
  outcome: string | null;
  notes: string | null;
  doneAt: string;
}

/** What to do for a family on the Do next list (GLOSSARY). */
export type Verb = "Reply" | "Call" | "Email" | "Nudge";
/** wrote = the parent wrote last and nobody answered; untouched = a new lead past the Settings hours (GLOSSARY). */
/** soon = a follow-up staff set earlier is tomorrow (ADR 0060). */
export type NextKind = "wrote" | "overdue" | "untouched" | "due" | "soon" | "stuck";

export interface NextRow {
  key: string;
  leadId: string;
  kind: NextKind;
  verb: Verb;
  family: string;
  parent: string;
  line: string; // the one-line why
  late: boolean; // red chip; amber otherwise
  chip: string | null; // age or overdue words; null for a task due later today (the screen shows its time)
  dueAt?: string;
  order: number; // within its kind, smaller first: when the wait began, when the task fell due, or minus days over limit
}

export interface Today {
  untouchedHours: number | null; // the Settings alert; null when it is not set
  calls: CallRow[];
  counts: { untouched: number; due: number; fromRules: number; visits: number; stuck: number };
  visits: VisitRow[];
  stuck: StuckRow[];
  done: DoneRow[];
  next: NextRow[]; // Do next: every family to act on, ranked by rankNext
}

const ms = (iso: string | null | undefined) => (iso ? Date.parse(iso) : -Infinity);
const latest = (isos: (string | null | undefined)[]) => Math.max(-Infinity, ...isos.map(ms));
const iso = (t: number) => (Number.isFinite(t) ? new Date(t).toISOString() : null);

export const familyOf = (l: LeadName) => `${l?.child_name || "Child"}${l?.grade ? ` (${gradeLabel(l.grade)})` : ""}`;

/** Email when the task's notes ask to email, mail or send something; otherwise a call. */
export const verbFor = (notes: string | null): Verb => (/\b(e-?mail|mail|send)/i.test(notes ?? "") ? "Email" : "Call");

/** Short age: minutes under an hour, hours under two days, then days. */
export function age(msAgo: number): string {
  if (msAgo < HOUR) return `${Math.max(0, Math.floor(msAgo / 60_000))} min`;
  if (msAgo < 2 * DAY) return `${Math.floor(msAgo / HOUR)} h`;
  return `${Math.floor(msAgo / DAY)} d`;
}

const TIER: Record<NextKind, number> = { wrote: 0, overdue: 1, untouched: 2, due: 3, soon: 4, stuck: 5 };

/** Do next, most urgent first (ADR 0043): parent wrote with no reply, overdue tasks, untouched new leads, tasks due
 * today, follow-ups tomorrow, stuck. Within each, by `order`. A family shows once, at its most urgent row. */
export function rankNext(rows: NextRow[]): NextRow[] {
  const seen = new Set<string>();
  return [...rows]
    .sort((a, b) => TIER[a.kind] - TIER[b.kind] || a.order - b.order)
    .filter((r) => !seen.has(r.leadId) && Boolean(seen.add(r.leadId)));
}

/** A date staff set to come back to a family: a meeting they booked or a task they wrote, today or later (ADR 0060). */
interface FollowUpDate {
  id: string;
  at: number;
  recorded: number;
  meeting: MeetingKind | null; // null for a task
  notes: string | null;
}

/** Each lead's follow-up dates still ahead (today included), earliest first. */
function followUpDates(input: TodayInput, start: number): Map<string, FollowUpDate[]> {
  const out = new Map<string, FollowUpDate[]>();
  const add = (leadId: string, f: FollowUpDate) => out.set(leadId, [...(out.get(leadId) ?? []), f].sort((a, b) => a.at - b.at));
  for (const v of input.visits) {
    if (v.status === "booked" && v.created_by && ms(v.starts_at) >= start)
      add(v.lead_id, { id: v.id, at: ms(v.starts_at), recorded: ms(v.created_at), meeting: v.kind ?? "campus", notes: null });
  }
  for (const c of input.tasks) {
    if (!c.done_at && c.created_by && ms(c.due_at) >= start)
      add(c.lead_id, { id: c.id, at: ms(c.due_at), recorded: ms(c.created_at), meeting: null, notes: c.notes });
  }
  return out;
}

export function buildToday(input: TodayInput, now: Date = new Date()): Today {
  const { start, end } = dayBounds(now);
  const t = now.getTime();
  const stageName = new Map(input.stages.map((s) => [s.id, s.name]));
  const stuckAfter = stuckAfterByStage(input.stages, input.alerts);
  const threshold = input.alerts.find((a) => a.key === "untouched")?.value.threshold;
  const untouchedHours = typeof threshold === "number" ? threshold : null;
  const open = new Map(input.leads.map((l) => [l.id, l]));
  const followUps = followUpDates(input, start);

  const untouched: CallRow[] = [];
  const stuck: StuckRow[] = [];
  const next: NextRow[] = [];
  for (const l of input.leads) {
    const convs = l.contact?.conversations ?? [];
    const lastInbound = latest(convs.map((c) => c.last_inbound_at));
    const lastContact = Math.max(lastInbound, latest(convs.map((c) => c.last_reply_at)));
    const stage = stageName.get(l.deal?.stage_id ?? "") ?? "";
    const who = { leadId: l.id, family: familyOf(l), parent: l.contact?.name ?? "" };

    // Untouched (GLOSSARY): the family is waiting on us (new lead, or wrote last) and nobody has acted since —
    // no stage move by a person, no call logged, no reply from staff — for longer than the Settings alert.
    // An imported lead is old, not new: it waits on us only once the parent writes after the import.
    const waitingSince = l.imported_at
      ? lastInbound > ms(l.imported_at) ? lastInbound : -Infinity
      : Math.max(ms(l.created_at), lastInbound);
    const lastAction = Math.max(
      latest(l.lead_stage_history.filter((h) => h.moved_by).map((h) => h.entered_at)),
      latest(l.lead_activity.filter((a) => a.kind === "call_task").map((a) => a.done_at)),
      latest(convs.map((c) => c.last_reply_at)),
      ...(followUps.get(l.id) ?? []).map((f) => f.recorded),
    );
    const waiting = lastAction < waitingSince;
    const over = untouchedHours != null && t - waitingSince > untouchedHours * HOUR;
    if (waiting && over) {
      untouched.push({
        leadId: l.id,
        key: `u-${l.id}`,
        why: "untouched",
        hours: Math.floor((t - waitingSince) / HOUR),
        family: who.family,
        parent: who.parent,
        stage,
        reason: lastInbound > ms(l.created_at) ? "Parent wrote, no reply yet" : "New lead, no action yet",
        lastContact: iso(Number.isFinite(lastContact) ? lastContact : ms(l.created_at)),
      });
    }
    // Do next: a parent who wrote last is owed a reply now, before the untouched alert's hours run out.
    const ago = age(t - waitingSince);
    if (waiting && waitingSince === lastInbound) {
      next.push({ ...who, key: `r-${l.id}`, kind: "wrote", verb: "Reply", line: `Parent wrote ${ago} ago, no reply`, late: over, chip: ago, order: waitingSince });
    } else if (waiting && over) {
      next.push({ ...who, key: `n-${l.id}`, kind: "untouched", verb: "Call", line: `New lead ${ago}, no action`, late: true, chip: ago, order: waitingSince });
    }

    const limit = stuckAfter[l.deal?.stage_id ?? ""];
    // A family with a follow-up date ahead isn't stuck: it comes back the day before, then on the day (ADR 0060).
    if (isStuck(l.days_in_stage, limit) && !followUps.has(l.id)) {
      const days = l.days_in_stage!;
      stuck.push({ leadId: l.id, family: who.family, stage, days, limit });
      next.push({ ...who, key: `s-${l.id}`, kind: "stuck", verb: "Nudge", line: `Stuck ${days} d in ${stage}`, late: false, chip: `${days - limit} d over`, order: limit - days });
    }
  }
  for (const [leadId, dates] of followUps) {
    const l = open.get(leadId);
    if (!l) continue;
    const who = { leadId, family: familyOf(l), parent: l.contact?.name ?? "" };
    const calledToday = l.lead_activity.some((a) => a.kind === "call_task" && ms(a.done_at) >= start);
    for (const f of dates) {
      if (f.at < end) {
        // Today: a task has its own row below and a visit or video call is on the visits strip; a phone call is a call.
        if (f.meeting === "phone" && !calledToday)
          next.push({ ...who, key: `m-${f.id}`, kind: "due", verb: "Call", line: "Phone call today", late: false, chip: null, dueAt: iso(f.at)!, order: f.at });
      } else if (f.at < end + DAY && f.recorded < start) {
        // Tomorrow: the reminder. Not for a date set only today, which staff have just dealt with.
        const line = f.meeting ? `${MEETING_KINDS[f.meeting]} tomorrow` : `Tomorrow: ${f.notes || "call back"}`;
        next.push({ ...who, key: `t-${f.id}`, kind: "soon", verb: f.meeting ? "Call" : verbFor(f.notes), line, late: false, chip: "Tomorrow", dueAt: iso(f.at)!, order: f.at });
      }
    }
  }
  untouched.sort((a, b) => b.hours! - a.hours!);
  stuck.sort((a, b) => b.days - b.limit - (a.days - a.limit));

  // A follow-up date replaces what was already due when staff set it, until its day is over. A task written with it or after it, or one
  // that falls due on a later day than it was set, still shows on its own day.
  const replaced = (c: CallTask) =>
    (followUps.get(c.lead_id) ?? []).some(
      (f) => f.id !== c.id && ms(c.created_at) < f.recorded && ms(c.due_at) < dayBounds(new Date(f.recorded)).end,
    );
  const openTasks = input.tasks
    .filter((c) => !c.done_at && ms(c.due_at) < end && open.has(c.lead_id) && !replaced(c))
    .sort((a, b) => ms(a.due_at) - ms(b.due_at));
  // A family shows once: an untouched lead's call tasks wait behind its untouched row.
  const shown = new Set(untouched.map((r) => r.leadId));
  const due: CallRow[] = [];
  for (const c of openTasks) {
    const l = open.get(c.lead_id)!;
    const convs = l.contact?.conversations ?? [];
    const last = Math.max(latest(convs.map((x) => x.last_inbound_at)), latest(convs.map((x) => x.last_reply_at)));
    const overdue = ms(c.due_at) < start;
    const reason = c.rule ? `Rule: ${c.rule.label}` : c.notes || "Call back";
    const family = familyOf(l);
    const parent = l.contact?.name ?? "";
    next.push({
      key: c.id,
      leadId: c.lead_id,
      kind: overdue ? "overdue" : "due",
      verb: verbFor(c.notes),
      family,
      parent,
      line: reason,
      late: overdue,
      chip: overdue ? `Overdue ${age(t - ms(c.due_at))}` : null,
      dueAt: c.due_at,
      order: ms(c.due_at),
    });
    if (shown.has(c.lead_id)) continue;
    due.push({
      leadId: c.lead_id,
      key: c.id,
      why: overdue ? "overdue" : "due",
      dueAt: c.due_at,
      family,
      parent,
      stage: stageName.get(l.deal?.stage_id ?? "") ?? "",
      reason,
      lastContact: iso(last),
    });
  }

  const visits = input.visits
    .filter((v) => ms(v.starts_at) >= start && ms(v.starts_at) < end && v.status !== "cancelled" && v.status !== "rescheduled")
    .sort((a, b) => ms(a.starts_at) - ms(b.starts_at));

  const done = input.tasks
    .filter((c) => c.done_at && ms(c.done_at) >= start && ms(c.done_at) < end)
    .sort((a, b) => ms(b.done_at) - ms(a.done_at))
    .map((c) => ({ id: c.id, leadId: c.lead_id, family: familyOf(c.lead), outcome: c.outcome, notes: c.notes, doneAt: c.done_at! }));

  return {
    untouchedHours,
    calls: [...untouched, ...due],
    counts: {
      untouched: untouched.length,
      due: due.length,
      fromRules: input.tasks.filter((c) => due.some((d) => d.key === c.id) && c.rule).length,
      visits: visits.length,
      stuck: stuck.length,
    },
    visits,
    stuck,
    done,
    next: rankNext(next),
  };
}
