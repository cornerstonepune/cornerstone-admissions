import { campusOfGrade } from "./ad-enquiry";

// The school's grades for admissions, and nothing else (Nimish, 11 Dec; ADR 0053): Daycare, PG, Nursery, K1, K2,
// Grade 1 to Grade 5, and "Grade 6 and above" for families asking about grades the school doesn't run yet (1 Jan 2027: to
// see how many want them; it is never a grade a child can be admitted to). Every place a grade is entered picks from this list; old free-text values are read through
// toGrade so the board, filters and reports show the school's words even before the data is cleaned.
export const HIGHER = "Grade 6 and above";
export const GRADES = ["Daycare", "PG", "Nursery", "K1", "K2", "Grade 1", "Grade 2", "Grade 3", "Grade 4", "Grade 5", HIGHER] as const;
export type Grade = (typeof GRADES)[number];

const SAME: Record<string, Grade> = {
  daycare: "Daycare",
  "day care": "Daycare",
  pg: "PG",
  playgroup: "PG",
  "play group": "PG",
  nursery: "Nursery",
  k1: "K1",
  "jr kg": "K1",
  "junior kg": "K1",
  lkg: "K1",
  k2: "K2",
  "sr kg": "K2",
  "senior kg": "K2",
  ukg: "K2",
};

/** The school's grade for a typed value, or null when it isn't one (e.g. "Playgroup + Daycare", which needs a person). */
export function toGrade(raw: string | null | undefined): Grade | null {
  const s = (raw ?? "").toLowerCase().replace(/[.\-_]+/g, " ").replace(/\s+/g, " ").trim();
  if (!s) return null;
  if (SAME[s]) return SAME[s];
  if (/^(?:grades?|class|std|g)? ?6 ?(?:\+|and above|& above|onwards)$/.test(s)) return HIGHER; // as the Instagram form writes it
  const n = /^(?:grade|class|std|g)? ?([1-5])$/.exec(s);
  return n ? (`Grade ${n[1]}` as Grade) : null;
}

/** How a lead's grade reads on screen: the school's word, else what was typed (so nothing is hidden). */
export const gradeLabel = (raw: string | null | undefined) => splitDaycare(raw).grade ?? (raw?.trim() || null);

/** A typed grade that may carry daycare ("Playgroup + Daycare"): the school's grade, and whether daycare was asked for. */
export function splitDaycare(raw: string | null | undefined): { grade: Grade | null; daycare: boolean } {
  const s = (raw ?? "").trim();
  const m = /^(.*?)\s*(?:\+|&|\band\b|\bwith\b)\s*day\s*care\s*$/i.exec(s);
  return m ? { grade: toGrade(m[1]), daycare: true } : { grade: toGrade(s), daycare: false };
}

/** The three groups the ad form asks about, for counting interest: a lead's grade or a form's band, or null if neither. */
export const BANDS = ["Playgroup to K2", "Grades 1 to 5", HIGHER] as const;
export function bandOf(raw: string | null | undefined): (typeof BANDS)[number] | null {
  const s = (raw ?? "").replace(/_/g, " ").trim();
  if (splitDaycare(s).grade === HIGHER || /^(?:grades?|class|std|g)?\s*(?:[6-9]|1[0-2])\b/i.test(s)) return HIGHER;
  if (/daycare/i.test(s)) return BANDS[0];
  const campus = campusOfGrade(splitDaycare(s).grade ?? s);
  return campus === "neev" ? BANDS[0] : campus === "gurukul" ? BANDS[1] : null;
}
