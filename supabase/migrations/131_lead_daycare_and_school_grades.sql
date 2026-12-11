-- 131 — Daycare is a yes/no beside the grade, and grades are the school's list (ADR 0053).
-- Nimish, 11 Dec: grades are Daycare, PG, Nursery, K1, K2, Grade 1 to Grade 5; any grade can come with daycare.
-- The app only writes those grades now (src/admissions/lib/grades.ts); this cleans what was typed before, mirroring
-- toGrade: "<grade> + Daycare" becomes that grade with daycare, Jr KG/LKG -> K1, Sr KG/UKG -> K2, Playgroup -> PG,
-- 1 / G1 / Class 1 / Std 1 -> Grade 1 (to 5). A word it can't map is left as typed for a person to set.
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS daycare boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.leads.daycare IS 'The family also wants daycare; any grade can come with it (ADR 0053).';

UPDATE public.leads
   SET daycare = true,
       grade = nullif(btrim(regexp_replace(regexp_replace(grade, '\s*(\+|&|\mand\M|\mwith\M)\s*day\s*care\s*$', '', 'i'), '^\s+|\s+$', '', 'g')), '')
 WHERE grade ~* '(\+|&|\mand\M|\mwith\M)\s*day\s*care\s*$';

UPDATE public.leads l
   SET grade = m.school
  FROM (
    SELECT id,
           CASE
             WHEN w IN ('daycare', 'day care') THEN 'Daycare'
             WHEN w IN ('pg', 'playgroup', 'play group') THEN 'PG'
             WHEN w = 'nursery' THEN 'Nursery'
             WHEN w IN ('k1', 'jr kg', 'junior kg', 'lkg') THEN 'K1'
             WHEN w IN ('k2', 'sr kg', 'senior kg', 'ukg') THEN 'K2'
             WHEN w ~ '^(grade|class|std|g)? ?[1-5]$' THEN 'Grade ' || right(w, 1)
           END AS school
      FROM (SELECT id, lower(regexp_replace(regexp_replace(regexp_replace(grade, '^\s+|\s+$', '', 'g'), '[._-]+', ' ', 'g'), '\s+', ' ', 'g')) AS w
              FROM public.leads WHERE grade IS NOT NULL) t
  ) m
 WHERE l.id = m.id AND m.school IS NOT NULL AND l.grade IS DISTINCT FROM m.school;
