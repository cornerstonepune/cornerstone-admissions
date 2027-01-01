// ADR 0055 · The Admit form: what the console needs, prefilled from the lead and checked before anything is sent.
import { describe, expect, it } from "vitest";
import { admitYears, consoleBody, parseAdmitForm, prefill, splitName, yearOf, type AdmitForm } from "./admit-form";

const DEC = new Date("2026-12-12T10:00:00+05:30");
const good: AdmitForm = {
  child: { first: "Aarav", last: "Shah", birthday: "2022-05-04" },
  year: "2027-28",
  grade: "PG",
  campus: "",
  daycare: false,
  joins_on: "",
  parents: [{ first: "Mira", last: "Shah", phone: "+91 98765 43210", email: "", relation: "Mother" }],
};
const parse = (change: Partial<AdmitForm>) => parseAdmitForm({ ...good, ...change }, DEC);

describe("the Admit form", () => {
  it("offers this school year and the next (April to March)", () => {
    expect(admitYears(DEC)).toEqual(["2026-27", "2027-28"]);
    expect(admitYears(new Date("2027-04-02"))).toEqual(["2027-28", "2028-29"]);
  });

  it("splits a name on its last word and leaves a one-word name's surname to staff", () => {
    expect(splitName("Aarav Kumar Shah")).toEqual({ first: "Aarav Kumar", last: "Shah" });
    expect(splitName("Aarav")).toEqual({ first: "Aarav", last: "" });
    expect(splitName("Swapnil Singh(old parent)")).toEqual({ first: "Swapnil", last: "Singh" });
  });

  it("reads the school year from a joining date: January is still this year", () => {
    expect(yearOf("2027-01-04")).toEqual("2026-27");
    expect(yearOf("2027-03-31")).toEqual("2026-27");
    expect(yearOf("2027-04-01")).toEqual("2027-28");
    expect(yearOf("2027-06-15")).toEqual("2027-28");
  });

  it("refuses a joining date outside the school year picked (Anvit, 21 Dec 2026: joins 4 Jan, sent as 2027-28)", () => {
    const got = parse({ year: "2027-28", grade: "K1", campus: "Gurukul", joins_on: "2027-01-04" });
    expect("error" in got && got.error).toMatch(/falls in 2026-27, not 2027-28/);
    expect(parse({ year: "2026-27", grade: "K1", campus: "Gurukul", joins_on: "2027-01-04" })).toHaveProperty("form");
    expect(parse({ joins_on: "2018-11-14" })).toHaveProperty("error"); // a birthday typed as the joining date
  });

  it("prefills a daycare-only child for this school year (Mahika, 21 Dec 2026)", () => {
    const f = prefill(
      { child_name: "Mahika", child_dob: "2025-11-13", grade: "Daycare", daycare: false, campus: { label: "Neev" }, deal: { contact: { name: "Swapnil Singh(old parent)", phone: "919585549867", email: null } } },
      DEC,
    );
    expect(f).toMatchObject({ year: "2026-27", grade: "Daycare", daycare: true });
    expect(f.parents[0]).toMatchObject({ first: "Swapnil", last: "Singh" });
  });

  it("prefills from the lead: next year, the school's grade, daycare, campus, the parent with the child's surname", () => {
    const f = prefill(
      {
        child_name: "Aarav Shah",
        child_dob: null,
        grade: "Nursery + Daycare",
        daycare: false,
        campus: { label: "Gurukul" },
        deal: { contact: { name: "Mira", phone: "919876543210", email: null } },
      },
      DEC,
    );
    expect(f).toMatchObject({ year: "2027-28", grade: "Nursery", daycare: true, campus: "Gurukul" });
    expect(f.parents[0]).toMatchObject({ first: "Mira", last: "Shah", phone: "919876543210" });
  });

  it("takes a complete form", () => {
    expect(parse({})).toEqual({ form: good });
  });

  it.each([
    [{ child: { first: "Aarav", last: "", birthday: "2022-05-04" } }, "surname"],
    [{ child: { first: "Aarav", last: "Shah", birthday: "" } }, "birthday"],
    [{ year: "2025-26" }, "school year"],
    [{ grade: "K1" as const }, "both campuses"],
    [{ parents: [{ ...good.parents[0], phone: "123" }] }, "mobile"],
    [{ parents: [] }, "parent's first name"],
  ])("refuses a form the console could not place (%#)", (change, says) => {
    const got = parse(change as Partial<AdmitForm>);
    expect("error" in got && got.error).toMatch(new RegExp(says));
  });

  it("sends the console's grade code; daycare only has no grade", () => {
    expect(consoleBody("l1", "s@x", { ...good, grade: "Nursery", campus: "Neev" })).toMatchObject({ lead: "l1", grade: "N", campus: "Neev", joins_on: null });
    const daycare = parse({ grade: "Daycare" });
    expect("form" in daycare && consoleBody("l1", "s@x", daycare.form)).toMatchObject({ grade: null, daycare: true, campus: null });
  });
});

it("never admits a child to Grade 6 and above, which is only for counting interest", () => {
  expect(parse({ grade: "Grade 6 and above" })).toEqual({ error: "Pick the grade the child joins." });
});
