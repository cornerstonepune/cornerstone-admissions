// ADR 0043 · Do next: one ranked list — parent wrote with no reply, overdue tasks (oldest first), untouched new leads
// (oldest first), tasks due today, stuck (furthest over first) — each family once, with the verb picked from the item.
import { describe, expect, it } from "vitest";
import { age, buildToday, rankNext, verbFor, type CallTask, type NextRow, type OpenLead } from "./today";

const NOW = new Date("2026-11-25T06:30:00Z"); // 12:00 in India
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();
const STAGES = [
  { id: "s-enq", name: "Enquiry" },
  { id: "s-vis", name: "Visited" },
];
const ALERTS = [
  { key: "untouched", value: { threshold: 24 } },
  { key: "stuck_s_vis", value: { stage: "s-vis", threshold: 7 } },
];

function lead(id: string, o: Partial<OpenLead> & { inbound?: string; reply?: string } = {}): OpenLead {
  const { inbound, reply, ...rest } = o;
  return {
    id,
    child_name: id,
    grade: null,
    created_at: hoursAgo(2),
    days_in_stage: 0,
    deal: { stage_id: "s-enq" },
    contact: { name: `Parent ${id}`, conversations: [{ last_inbound_at: inbound ?? null, last_reply_at: reply ?? null }] },
    lead_stage_history: [{ entered_at: hoursAgo(100), moved_by: "staff" }],
    lead_activity: [],
    ...rest,
  };
}
const task = (id: string, leadId: string, o: Partial<CallTask> = {}): CallTask => ({
  id,
  lead_id: leadId,
  due_at: hoursAgo(1),
  done_at: null,
  outcome: null,
  notes: null,
  rule: null,
  lead: { child_name: leadId, grade: null },
  ...o,
});
const next = (leads: OpenLead[], tasks: CallTask[] = []) =>
  buildToday({ leads, tasks, visits: [], alerts: ALERTS, stages: STAGES }, NOW).next;

describe("verbFor", () => {
  it("is Email when the notes ask to email, mail or send; otherwise Call", () => {
    expect(verbFor("Email the fee structure to Priya")).toBe("Email");
    expect(verbFor("e-mail the brochure")).toBe("Email");
    expect(verbFor("Mail the forms")).toBe("Email");
    expect(verbFor("Send the bus routes")).toBe("Email");
    expect(verbFor("Ask about the sibling discount")).toBe("Call");
    expect(verbFor(null)).toBe("Call");
  });
});

describe("age", () => {
  it("reads in minutes, then hours, then days past two days", () => {
    expect(age(20 * 60_000)).toBe("20 min");
    expect(age(31 * 3_600_000)).toBe("31 h");
    expect(age(50 * 3_600_000)).toBe("2 d");
  });
});

describe("rankNext", () => {
  const row = (leadId: string, kind: NextRow["kind"], order: number): NextRow => ({
    key: `${kind}-${leadId}`,
    leadId,
    kind,
    verb: "Call",
    family: leadId,
    parent: "",
    line: "",
    late: false,
    chip: null,
    order,
  });

  it("puts wrote first, then overdue, untouched, due today, stuck; smaller order first within each", () => {
    const ranked = rankNext([
      row("s", "stuck", -3),
      row("d", "due", 5),
      row("u2", "untouched", 2),
      row("u1", "untouched", 1),
      row("o", "overdue", 9),
      row("w", "wrote", 7),
    ]);
    expect(ranked.map((r) => r.leadId)).toEqual(["w", "o", "u1", "u2", "d", "s"]);
  });

  it("shows a family once, at its most urgent row", () => {
    const ranked = rankNext([row("a", "stuck", 0), row("a", "due", 0), row("a", "wrote", 0), row("b", "due", 0)]);
    expect(ranked.map((r) => r.key)).toEqual(["wrote-a", "due-b"]);
  });
});

describe("Do next from the day's rows", () => {
  it("ranks a parent's fresh message over an overdue task, a new lead, a task due today and a stuck lead", () => {
    const rows = next(
      [
        lead("new", { created_at: hoursAgo(31), lead_stage_history: [] }),
        lead("wrote", { inbound: hoursAgo(2) }),
        lead("late"),
        lead("later"),
        lead("stuck", { deal: { stage_id: "s-vis" }, days_in_stage: 21 }),
      ],
      [
        task("t-today", "later", { due_at: "2026-11-25T11:30:00Z" }),
        task("t-old", "late", { due_at: "2026-11-23T05:00:00Z", notes: "Email the fee structure to Priya" }),
      ],
    );
    expect(rows.map((r) => [r.leadId, r.verb, r.line, r.chip])).toEqual([
      ["wrote", "Reply", "Parent wrote 2 h ago, no reply", "2 h"],
      ["late", "Email", "Email the fee structure to Priya", "Overdue 2 d"],
      ["new", "Call", "New lead 31 h, no action", "31 h"],
      ["later", "Call", "Call back", null],
      ["stuck", "Nudge", "Stuck 21 d in Visited", "14 d over"],
    ]);
    expect(rows.map((r) => r.late)).toEqual([false, true, true, false, false]);
    expect(rows[3].dueAt).toBe("2026-11-25T11:30:00Z");
  });

  it("drops a message once staff reply, and a new lead before the untouched hours", () => {
    expect(next([lead("replied", { inbound: hoursAgo(3), reply: hoursAgo(1) }), lead("fresh", { lead_stage_history: [] })])).toEqual([]);
  });

  it("shows a rule's task by its rule", () => {
    const rows = next([lead("a")], [task("t", "a", { rule: { label: "Visit +2 days" } })]);
    expect(rows.map((r) => [r.verb, r.line])).toEqual([["Call", "Rule: Visit +2 days"]]);
  });
});
