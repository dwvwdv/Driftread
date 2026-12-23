-- The newest few item titles the probe saw when it validated a candidate, so
-- a reviewer can tell what a feed carries without opening it. Third-party
-- text, cleaned by services/discovery_candidates.py before insert. Rows from
-- before this migration keep an empty array. See docs/FEATURES.md「主動發現管道」.
ALTER TABLE driftread.discovery_candidates
 ADD COLUMN IF NOT EXISTS sample_titles text[] NOT NULL DEFAULT '{}';

DO $$
BEGIN
 IF NOT EXISTS (
  SELECT 1 FROM pg_constraint
  WHERE conname='discovery_candidates_sample_titles_check'
   AND conrelid='driftread.discovery_candidates'::regclass
 ) THEN
  ALTER TABLE driftread.discovery_candidates
   ADD CONSTRAINT discovery_candidates_sample_titles_check
   CHECK (cardinality(sample_titles) <= 3);
 END IF;
END $$;

NOTIFY pgrst, 'reload schema';
