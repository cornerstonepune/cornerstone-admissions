// The board's filter bar: search, campus, grade, source and stuck only, all on the deals already loaded.
import { describe, expect, it } from "vitest";
import { filterBoard, filterOptions, NO_FILTER, type LeadSummary } from "./pipeline";

const lead = (l: Partial<LeadSummary>): LeadSummary => ({
  id: "l",
  child_name: null,
  grade: null,
  exit: null,
  admitted_at: null,
  days_in_stage: 1,
  created_at: "2026-11-01T00:00:00Z",
  exited_at: null,
  imported_at: null,
  campus: null,
  source: null,
  ...l,
});

const deals = [
  {
    id: "a",
    stage_id: "s1",
    contact: { name: "Priya Shah", phone: "+91 98765 43210" },
    lead: lead({ child_name: "Aarav", grade: "Grade 2", campus: { label: "Neev", sort_order: 2 }, source: { label: "Walk-in" }, days_in_stage: 9 }),
  },
  {
    id: "b",
    stage_id: "s1",
    contact: { name: "Rohan Mehta", phone: "9123456789" },
    lead: lead({ child_name: "Diya", grade: "Nursery", campus: { label: "Gurukul", sort_order: 1 }, source: { label: "Website" } }),
  },
  {
    id: "c",
    stage_id: "s2",
    contact: { name: "Kavita Rao", phone: "9000000000" },
    lead: lead({ child_name: "Ishaan", grade: "Grade 10", campus: { label: "Neev", sort_order: 2 }, source: { label: "Walk-in" }, days_in_stage: 30 }),
  },
  // stuck by days, but closed: never "stuck"
  { id: "d", stage_id: "s1", contact: null, lead: lead({ child_name: "Meera", exit: "lost", days_in_stage: 20 }) },
  // an upstream deal with no lead
  { id: "e", stage_id: "s1", contact: { name: "Old deal", phone: "" }, lead: null },
];
const stuckAfter = { s1: 7 };
const ids = (f: Partial<typeof NO_FILTER>) => filterBoard(deals, { ...NO_FILTER, ...f }, stuckAfter).map((d) => d.id);

describe("filterBoard", () => {
  it("lets everything through with no filter", () => {
    expect(ids({})).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("searches child name, parent name and phone, ignoring case", () => {
    expect(ids({ q: "aarav" })).toEqual(["a"]);
    expect(ids({ q: "MEHTA" })).toEqual(["b"]);
    expect(ids({ q: "  diya " })).toEqual(["b"]);
    expect(ids({ q: "+91 98765" })).toEqual(["a"]);
  });

  it("matches phone digits whatever the spacing", () => {
    expect(ids({ q: "9876543" })).toEqual(["a"]);
    expect(ids({ q: "91234 56789" })).toEqual(["b"]);
  });

  it("filters by campus, grade and source, and combines them", () => {
    expect(ids({ campus: "Neev" })).toEqual(["a", "c"]);
    expect(ids({ grade: "Nursery" })).toEqual(["b"]);
    expect(ids({ source: "Walk-in" })).toEqual(["a", "c"]);
    expect(ids({ campus: "Neev", grade: "Grade 10" })).toEqual(["c"]);
    expect(ids({ campus: "Gurukul", q: "aarav" })).toEqual([]);
  });

  it("stuck only keeps open leads past their stage's days (a stage without an alert has none stuck)", () => {
    expect(ids({ stuckOnly: true })).toEqual(["a"]);
  });

  it("time in stage keeps open leads at least that many days in their stage (ADR 0053)", () => {
    expect(ids({ minDays: 7 })).toEqual(["a", "c"]);
    expect(ids({ minDays: 14 })).toEqual(["c"]);
    expect(ids({ minDays: 30 })).toEqual(["c"]);
  });

  it("with daycare keeps only leads that also want daycare (ADR 0053)", () => {
    const d = [
      { id: "y", stage_id: "s1", contact: null, lead: lead({ grade: "PG", daycare: true }) },
      { id: "n", stage_id: "s1", contact: null, lead: lead({ grade: "PG" }) },
    ];
    expect(filterBoard(d, { ...NO_FILTER, daycare: true }, stuckAfter).map((x) => x.id)).toEqual(["y"]);
  });

  it("reads an old grade word as the school's grade", () => {
    const old = [{ id: "j", stage_id: "s1", contact: null, lead: lead({ grade: "Jr KG" }) }];
    expect(filterBoard(old, { ...NO_FILTER, grade: "K1" }, stuckAfter).map((d) => d.id)).toEqual(["j"]);
  });
});

describe("filterOptions", () => {
  it("lists the campuses and sources present, once each (campuses in settings order); grades are the school's list, then any old word not on it (ADR 0053)", () => {
    expect(filterOptions(deals)).toEqual({
      campuses: ["Gurukul", "Neev"],
      grades: ["Daycare", "PG", "Nursery", "K1", "K2", "Grade 1", "Grade 2", "Grade 3", "Grade 4", "Grade 5", "Grade 6 and above", "Grade 10"],
      sources: ["Walk-in", "Website"],
    });
  });
  it("lists every active source from settings too, so a QR source with no lead yet can still be picked (ADR 0057)", () => {
    expect(filterOptions(deals, ["Referral card", "Website", "Neev QR"]).sources).toEqual(["Neev QR", "Referral card", "Walk-in", "Website"]);
  });
});
