-- Classes become persistent classrooms (unique by school + name).
-- Student class history gains academic_year so placement year is tracked on the student side.

-- 1) Track placement year on history
ALTER TABLE "student_class_history"
  ADD COLUMN IF NOT EXISTS "academic_year" INTEGER;

CREATE INDEX IF NOT EXISTS "student_class_history_academic_year_idx"
  ON "student_class_history"("academic_year");

-- Backfill history year from the student's current academic_year when missing
UPDATE "student_class_history" h
SET "academic_year" = s."academic_year"
FROM "students" s
WHERE h."student_id" = s."id"
  AND h."academic_year" IS NULL;

-- 2) Resolve duplicate class names before unique(school_id, name)
-- Keep the row with the most students (then newest year) as the canonical name;
-- rename older duplicates to "Name (YYYY)".
WITH ranked AS (
  SELECT
    c.id,
    c.school_id,
    c.name,
    c.academic_year,
    COUNT(s.id) AS student_count,
    ROW_NUMBER() OVER (
      PARTITION BY c.school_id, c.name
      ORDER BY COUNT(s.id) DESC, c.academic_year DESC NULLS LAST, c.created_at DESC
    ) AS rn
  FROM "classes" c
  LEFT JOIN "students" s ON s.class_id = c.id
  GROUP BY c.id, c.school_id, c.name, c.academic_year, c.created_at
)
UPDATE "classes" c
SET "name" = c."name" || ' (' || COALESCE(c."academic_year"::text, 'legacy') || ')'
FROM ranked r
WHERE c.id = r.id
  AND r.rn > 1;

-- Prefer a single Unassigned per school: rename year-stamped Unassigned duplicates
WITH unassigned_ranked AS (
  SELECT
    c.id,
    ROW_NUMBER() OVER (
      PARTITION BY c.school_id
      ORDER BY COUNT(s.id) DESC, c.academic_year DESC NULLS LAST, c.created_at DESC
    ) AS rn
  FROM "classes" c
  LEFT JOIN "students" s ON s.class_id = c.id
  WHERE c.name = 'Unassigned' OR c.name LIKE 'Unassigned (%'
  GROUP BY c.id, c.school_id, c.academic_year, c.created_at
)
UPDATE "classes" c
SET "name" = 'Unassigned (archive ' || COALESCE(c."academic_year"::text, c.id::text) || ')'
FROM unassigned_ranked r
WHERE c.id = r.id
  AND r.rn > 1
  AND (c.name = 'Unassigned' OR c.name LIKE 'Unassigned (%');

-- Ensure the surviving unassigned row is named exactly Unassigned
WITH survivors AS (
  SELECT DISTINCT ON (c.school_id) c.id
  FROM "classes" c
  WHERE c.name = 'Unassigned' OR c.name LIKE 'Unassigned (%'
  ORDER BY c.school_id, CASE WHEN c.name = 'Unassigned' THEN 0 ELSE 1 END, c.created_at DESC
)
UPDATE "classes" c
SET "name" = 'Unassigned'
FROM survivors s
WHERE c.id = s.id;

-- 3) Drop year-scoped uniqueness and add persistent uniqueness
ALTER TABLE "classes" DROP CONSTRAINT IF EXISTS "classes_school_id_name_academic_year_key";

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'classes_school_id_name_key'
  ) THEN
    ALTER TABLE "classes" ADD CONSTRAINT "classes_school_id_name_key" UNIQUE ("school_id", "name");
  END IF;
END $$;

-- 4) Detach classes from academic years (keep columns as nullable legacy metadata)
ALTER TABLE "classes" ALTER COLUMN "academic_year" DROP NOT NULL;

UPDATE "classes"
SET "academic_year_id" = NULL,
    "academic_year" = NULL
WHERE "name" NOT LIKE '% (archive %'
  AND "name" NOT LIKE '% (20%';
