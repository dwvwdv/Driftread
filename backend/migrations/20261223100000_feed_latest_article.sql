-- When each source's newest stored article landed, so the catalogue can sort
-- by recent activity and cards can show it (docs/FEATURES.md, 「信息源目錄」).
-- Maintained by the same statement-level insert trigger that already keeps
-- feeds.article_count (lean pipeline): one UPDATE per source per batch, no
-- extra row write. Deletes (cap, TTL, cleanup) remove the oldest articles,
-- so the value is left as is; it means "newest seen", not a live max.

ALTER TABLE driftread.feeds ADD COLUMN IF NOT EXISTS latest_article_at timestamptz;

CREATE OR REPLACE FUNCTION driftread.count_feed_articles() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
 -- Every article insert/delete path already holds the feed row lock
 -- (ingest, cap, TTL, admin cleanup), so this adds no new lock order.
 IF TG_OP='INSERT' THEN
  UPDATE driftread.feeds f SET article_count=f.article_count+d.n,
   latest_article_at=greatest(f.latest_article_at,d.latest)
  FROM (SELECT feed_id,count(*)::int AS n,max(timeline_at) AS latest FROM new_articles GROUP BY feed_id) d
  WHERE f.id=d.feed_id;
 ELSE
  UPDATE driftread.feeds f SET article_count=greatest(0,f.article_count-d.n)
  FROM (SELECT feed_id,count(*)::int AS n FROM old_articles GROUP BY feed_id) d WHERE f.id=d.feed_id;
 END IF;
 RETURN NULL;
END $$;

-- Start from the truth for sources that already have articles.
UPDATE driftread.feeds f SET latest_article_at=c.latest
FROM (SELECT feed_id,max(timeline_at) AS latest FROM driftread.articles GROUP BY feed_id) c
WHERE f.id=c.feed_id AND f.latest_article_at IS DISTINCT FROM c.latest;

NOTIFY pgrst, 'reload schema';
