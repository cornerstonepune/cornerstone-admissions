// ADR 0060 · A follow-up date staff set takes a family off Do next until the day before, then the day itself.
import { describe, expect, it } from "vitest";
import { buildToday, type CallTask, type OpenLead, type VisitRow } from "./today";

// The real case: a sheet task due 27 Nov never ticked, then on 22 Dec staff booked a phone call for 2 Feb.
const SET = "2026-12-22T06:52:15Z";
const CALL_AT = "2027-02-02T06:51:00Z";
const STAGES = [{ id: "s", name: "Deciding" }];
const ALERTS = [
  { key: "untouched", value: { threshold: 24 } },
  { key: "stuck_deciding", value: { stage: "s", threshold: 21 } },
];
const lead = (o: Partial<OpenLead> & { inbound?: string } = {}): OpenLead => {
  const { inbound, ...rest } = o;
  return {
    id: "a",
    child_name: "Asha",
    grade: null,
    created_at: "2026-11-26T10:14:00Z",
    days_in_stage: 60,
    deal: { stage_id: "s" },
    contact: { name: "Parent", conversations: [{ last_inbound_at: inbound ?? null, last_reply_at: null }] },
    lead_stage_history: [],
    lead_activity: [],
    ...rest,
  };
};
const task = (id: string, o: Partial<CallTask> = {}): CallTask => ({
  id,
  lead_id: "a",
  due_at: "2026-11-27T05:30:00Z",
  done_at: null,
  outcome: null,
  notes: "Follow up after the visit",
  created_at: "2026-11-26T18:56:00Z",
  created_by: "staff",
  rule: null,
  lead: { child_name: "Asha", grade: null },
  ...o,
});
const meeting = (o: Partial<VisitRow> = {}): VisitRow => ({
  id: "v",
  lead_id: "a",
  starts_at: CALL_AT,
  status: "booked",
  kind: "phone",
  created_at: SET,
  created_by: "staff",
  campus: null,
  lead: { child_name: "Asha", grade: null },
  ...o,
});
const day = (now: string, o: { lead?: OpenLead; tasks?: CallTask[]; visits?: VisitRow[] } = {}) =>
  buildToday(
    { leads: [o.lead ?? lead()], tasks: o.tasks ?? [task("old")], visits: o.visits ?? [meeting()], alerts: ALERTS, stages: STAGES },
    new Date(now),
  );
const rows = (...args: Parameters<typeof day>) => day(...args).next.map((r) => [r.kind, r.verb, r.line, r.chip]);

describe("a follow-up date", () => {
  it("shows the overdue task without one", () => {
    expect(rows("2026-12-22T07:00:00Z", { visits: [] })[0][0]).toBe("overdue");
  });

  it("takes the family off every list until the day before", () => {
    for (const now of ["2026-12-22T07:00:00Z", "2027-01-15T07:00:00Z", "2027-01-31T18:29:00Z"]) {
      const t = day(now);
      expect([t.next, t.calls, t.stuck]).toEqual([[], [], []]);
    }
  });

  it("reminds the day before, from midnight in India", () => {
    expect(rows("2027-01-31T18:31:00Z")).toEqual([["soon", "Call", "Phone call tomorrow", "Tomorrow"]]);
  });

  it("shows the phone call on the day, until a call is logged", () => {
    expect(rows("2027-02-02T04:00:00Z")).toEqual([["due", "Call", "Phone call today", null]]);
    const called = lead({ lead_activity: [{ kind: "call_task", done_at: "2027-02-02T07:00:00Z" }] });
    expect(rows("2027-02-02T08:00:00Z", { lead: called })).toEqual([]);
  });

  it("brings back what was held once the day has passed", () => {
    expect(rows("2027-02-03T04:00:00Z")[0][0]).toBe("overdue");
  });

  it("works the same for a task with a later day", () => {
    const o = { visits: [], tasks: [task("old"), task("feb", { due_at: "2027-02-02T04:30:00Z", created_at: SET, notes: "Email the fee sheet" })] };
    expect(rows("2027-01-15T07:00:00Z", o)).toEqual([]);
    expect(rows("2027-02-01T07:00:00Z", o)).toEqual([["soon", "Email", "Tomorrow: Email the fee sheet", "Tomorrow"]]);
    expect(rows("2027-02-02T03:00:00Z", o)).toEqual([["due", "Email", "Email the fee sheet", null]]);
  });
});

describe("what still shows", () => {
  it("a parent's message after the date was set, not one from before it", () => {
    expect(rows("2026-12-24T07:00:00Z", { lead: lead({ inbound: "2026-12-24T05:00:00Z" }) })[0][0]).toBe("wrote");
    expect(rows("2026-12-24T07:00:00Z", { lead: lead({ inbound: "2026-12-22T05:00:00Z" }) })).toEqual([]);
  });

  it("a task written with the date, and an earlier one that falls due later", () => {
    const withIt = task("brochure", { created_at: SET, due_at: "2026-12-23T04:30:00Z", notes: "Send the brochure" });
    const later = task("later", { created_at: "2026-12-20T05:00:00Z", due_at: "2026-12-26T04:30:00Z", notes: "Ask about the bus" });
    expect(rows("2026-12-23T03:00:00Z", { tasks: [withIt] })).toEqual([["due", "Email", "Send the brochure", null]]);
    expect(rows("2026-12-26T03:00:00Z", { tasks: [later] })).toEqual([["due", "Call", "Ask about the bus", null]]);
  });

  it("everything, when the family booked it themselves or it was cancelled", () => {
    expect(rows("2026-12-22T07:00:00Z", { visits: [meeting({ created_by: null })] })[0][0]).toBe("overdue");
    expect(rows("2026-12-22T07:00:00Z", { visits: [meeting({ status: "cancelled" })] })[0][0]).toBe("overdue");
  });

  it("no reminder for a date set only today for tomorrow", () => {
    expect(rows("2027-02-01T07:00:00Z", { tasks: [], visits: [meeting({ created_at: "2027-02-01T06:00:00Z" })] })).toEqual([]);
  });
});
