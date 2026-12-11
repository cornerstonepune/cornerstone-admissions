// The school's grades for admissions, and nothing else (Nimish, 11 Dec; ADR 0051): Daycare, PG, Nursery, K1, K2,
// Grade 1 to Grade 5. Every place a grade is entered picks from this list; old free-text values are read through
// toGrade so the board, filters and reports show the school's words even before the data is cleaned.
export const GRADES = ["Daycare", "PG", "Nursery", "K1", "K2", "Grade 1", "Grade 2", "Grade 3", "Grade 4", "Grade 5"] as const;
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
  const s = (raw ?? "").trim().toLowerCase().replace(/[.\-_]+/g, " ").replace(/\s+/g, " ");
  if (!s) return null;
  if (SAME[s]) return SAME[s];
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
