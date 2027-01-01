// The Admit form (ADR 0055): what the school console needs to make an admitted child's family, parents and child.
// Pure: the lead panel prefills and checks it, the server checks it again before it is stored and sent.
import { splitDaycare, type Grade } from "./grades";

export interface AdmitParent {
  first: string;
  last: string;
  phone: string;
  email: string;
  relation: string;
}

export interface AdmitForm {
  child: { first: string; last: string; birthday: string }; // birthday yyyy-mm-dd
  year: string; // the school year joined, "2027-28"
  grade: Grade; // the school's word; Daycare = daycare only
  campus: string; // "Neev" | "Gurukul" | "" (only when the grade runs at one campus)
  daycare: boolean; // daycare beside a grade
  joins_on: string; // yyyy-mm-dd or ""
  parents: AdmitParent[]; // 1 to 3, the first is the lead's parent
}

/** The console's grade code for the school's word; null = daycare only. None for Grade 6 and above: no child can be admitted to it. */
export const CONSOLE_GRADE: Partial<Record<Grade, string | null>> = {
  Daycare: null,
  PG: "PG",
  Nursery: "N",
  K1: "K1",
  K2: "K2",
  "Grade 1": "G1",
  "Grade 2": "G2",
  "Grade 3": "G3",
  "Grade 4": "G4",
  "Grade 5": "G5",
};
/** Nursery and K1 run at both campuses, so the form must say which (the console refuses otherwise). */
export const NEEDS_CAMPUS: readonly Grade[] = ["Nursery", "K1"];
export const CAMPUSES = ["Neev", "Gurukul"] as const;

/** The school year (April to March) holding `day`, and the next: the two a child can be admitted for. */
export function admitYears(day: Date = new Date()): [string, string] {
  const start = day.getMonth() >= 3 ? day.getFullYear() : day.getFullYear() - 1;
  const label = (y: number) => `${y}-${String((y + 1) % 100).padStart(2, "0")}`;
  return [label(start), label(start + 1)];
}

/** The school year (April to March) a yyyy-mm-dd day falls in: "2027-01-04" → "2026-27". */
export function yearOf(day: string): string {
  return admitYears(new Date(`${day}T12:00:00`))[0];
}

/** Last word is the surname: "Aarav Kumar Shah" → Aarav Kumar / Shah. One word leaves the surname for staff to fill.
 *  A note in brackets is the staff's, not the name: "Swapnil Singh(old parent)" → Swapnil / Singh. */
export function splitName(full: string | null | undefined): { first: string; last: string } {
  const words = (full ?? "").replace(/\([^)]*\)?/g, " ").trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) return { first: words[0] ?? "", last: "" };
  return { first: words.slice(0, -1).join(" "), last: words[words.length - 1] };
}

interface LeadLike {
  child_name: string | null;
  child_dob: string | null;
  grade: string | null;
  daycare: boolean;
  campus?: { label: string } | null;
  deal: { contact: { name: string | null; phone: string; email: string | null } | null };
}

/** The form as far as the lead already knows it; the parent's surname defaults to the child's. */
export function prefill(lead: LeadLike, day: Date = new Date()): AdmitForm {
  const child = splitName(lead.child_name);
  const parent = splitName(lead.deal.contact?.name);
  const { grade, daycare } = splitDaycare(lead.grade);
  const campus = lead.campus?.label ?? "";
  return {
    child: { ...child, birthday: lead.child_dob ?? "" },
    // daycare runs all year, so a daycare-only child joins this year; a grade place is usually for the next
    year: admitYears(day)[grade === "Daycare" ? 0 : 1],
    grade: grade ?? "PG",
    campus: (CAMPUSES as readonly string[]).includes(campus) ? campus : "",
    daycare: grade === "Daycare" || daycare || lead.daycare,
    joins_on: "",
    parents: [
      {
        first: parent.first,
        last: parent.last || child.last,
        phone: lead.deal.contact?.phone ?? "",
        email: lead.deal.contact?.email ?? "",
        relation: "",
      },
    ],
  };
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** The form from untrusted JSON, or what is wrong with it in the staff's words. */
export function parseAdmitForm(raw: unknown, day: Date = new Date()): { form: AdmitForm } | { error: string } {
  const b = (raw ?? {}) as Record<string, unknown>;
  const c = (b.child ?? {}) as Record<string, unknown>;
  const child = { first: str(c.first, 80), last: str(c.last, 80), birthday: str(c.birthday, 10) };
  if (!child.first || !child.last) return { error: "The child's first name and surname are both needed." };
  if (!DATE.test(child.birthday) || Number.isNaN(Date.parse(child.birthday))) return { error: "The child's birthday is needed." };
  const year = str(b.year, 7);
  if (!admitYears(day).includes(year)) return { error: `Pick the school year the child joins: ${admitYears(day).join(" or ")}.` };
  const grade = str(b.grade, 20) as Grade;
  if (!(grade in CONSOLE_GRADE)) return { error: "Pick the grade the child joins." };
  const campus = str(b.campus, 20);
  if (campus && !(CAMPUSES as readonly string[]).includes(campus)) return { error: "Pick Neev or Gurukul." };
  if (NEEDS_CAMPUS.includes(grade) && !campus) return { error: `${grade} runs at both campuses: pick one.` };
  const joins_on = str(b.joins_on, 10);
  if (joins_on && (!DATE.test(joins_on) || Number.isNaN(Date.parse(joins_on)))) return { error: "The joining date is not a date." };
  if (joins_on && yearOf(joins_on) !== year)
    return { error: `The joining date falls in ${yearOf(joins_on)}, not ${year}. Pick the school year the date is in, or change the date.` };
  const list = Array.isArray(b.parents) ? b.parents.slice(0, 3) : [];
  const parents = list
    .map((p) => {
      const o = (p ?? {}) as Record<string, unknown>;
      return { first: str(o.first, 80), last: str(o.last, 80), phone: str(o.phone, 30), email: str(o.email, 120), relation: str(o.relation, 30) };
    })
    .filter((p) => p.first || p.last || p.phone || p.email);
  if (!parents.length || !parents[0].first) return { error: "The parent's first name is needed." };
  if (parents.some((p) => !p.first)) return { error: "Every parent listed needs a first name." };
  if (!parents.some((p) => p.phone.replace(/\D/g, "").length >= 10)) return { error: "At least one parent needs a mobile number." };
  return { form: { child, year, grade, campus, daycare: grade === "Daycare" ? true : b.daycare === true, joins_on, parents } };
}

/** The body POST /admissions/admit takes (the console's ADR 0219). */
export function consoleBody(leadId: string, by: string, f: AdmitForm) {
  return {
    lead: leadId,
    by,
    child: f.child,
    year: f.year,
    grade: CONSOLE_GRADE[f.grade] ?? null,
    campus: f.campus || null,
    daycare: f.daycare,
    joins_on: f.joins_on || null,
    parents: f.parents,
  };
}
