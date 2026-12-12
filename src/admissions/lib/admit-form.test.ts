// ADR 0055 · The Admit form: what the console needs, prefilled from the lead and checked before anything is sent.
import { describe, expect, it } from "vitest";
import { admitYears, consoleBody, parseAdmitForm, prefill, splitName, type AdmitForm } from "./admit-form";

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
