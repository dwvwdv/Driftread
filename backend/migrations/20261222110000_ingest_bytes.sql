-- source_ingest_activity: per-source stored bytes of new articles (#117).
--
-- Same signature and jsonb contract as 20261022020000_storage_observability;
-- every item gains new_article_bytes and the result gains top_bytes (sources
-- ranked by the stored size of the articles they added in the window). The
-- article counts alone could not say which sources fill the database. The
-- extra work is one primary-key lookup per new article in the window, which
-- the function already joins for fetched_at. Display only: nothing reads it to
-- throttle, cap or archive a source.
CREATE OR REPLACE FUNCTION driftread.source_ingest_activity(
    p_hours integer, p_limit integer,
    p_alert_new_articles integer, p_alert_revision_updates integer,
    p_alert_per_article numeric, p_alert_min_updates integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = pg_catalog AS $$
DECLARE
    v_now timestamptz := now();
    v_since timestamptz;
BEGIN
    IF p_hours IS NULL OR p_hours NOT BETWEEN 1 AND 168 OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 50 THEN
        RAISE EXCEPTION 'invalid ingest activity window' USING ERRCODE = '22023';
    END IF;
    IF coalesce(p_alert_new_articles, 0) < 1 OR coalesce(p_alert_revision_updates, 0) < 1
       OR coalesce(p_alert_per_article, 0) <= 0 OR coalesce(p_alert_min_updates, 0) < 1 THEN
        RAISE EXCEPTION 'invalid ingest activity thresholds' USING ERRCODE = '22023';
    END IF;
    v_since := v_now - make_interval(hours => p_hours);
    RETURN (
        WITH win AS (
            SELECT r.article_id, r.revision_number, a.feed_id, a.backfill,
                   a.fetched_at >= v_since AS is_new,
                   p.article_id IS NOT NULL AS has_previous,
                   p.content_hash IS DISTINCT FROM r.content_hash AS content_changed
            FROM driftread.article_revisions r
            JOIN driftread.articles a ON a.id = r.article_id
            LEFT JOIN driftread.article_revisions p
              ON p.article_id = r.article_id AND p.revision_number = r.revision_number - 1
            WHERE r.recorded_at >= v_since
        ), per_feed AS (
            SELECT feed_id,
                   count(DISTINCT article_id) FILTER (WHERE is_new) AS new_articles,
                   count(DISTINCT article_id) FILTER (WHERE is_new AND backfill) AS backfill_articles,
                   count(*) FILTER (WHERE revision_number > 1) AS revision_updates,
                   count(DISTINCT article_id) FILTER (WHERE revision_number > 1) AS revised_articles,
                   count(*) FILTER (WHERE revision_number > 1 AND has_previous AND content_changed) AS content_changes,
                   count(*) FILTER (WHERE revision_number > 1 AND has_previous AND NOT content_changed) AS metadata_only_changes
            FROM win GROUP BY feed_id
        ), new_bytes AS (
            -- Stored size (pg_column_size: after TOAST compression) of the
            -- articles first fetched in the window, as they are now. Display
            -- only; it answers "who fills the database", which a plain count
            -- cannot (a 200-word wire item and a long essay count the same).
            SELECT a.feed_id,
                   sum(coalesce(pg_column_size(a.content), 0)
                       + coalesce(pg_column_size(a.summary), 0)
                       + coalesce(pg_column_size(a.title), 0))::bigint AS new_article_bytes
            FROM (SELECT DISTINCT article_id FROM win WHERE is_new) n
            JOIN driftread.articles a ON a.id = n.article_id
            GROUP BY a.feed_id
        ), alerted AS (
            -- The only copy of the threshold predicate; the API shows these
            -- reasons as-is (values come from the caller).
            SELECT s.*, coalesce(b.new_article_bytes, 0) AS new_article_bytes, array_remove(ARRAY[
                       CASE WHEN s.new_articles >= p_alert_new_articles THEN 'new_articles' END,
                       CASE WHEN s.revision_updates >= p_alert_revision_updates THEN 'revision_updates' END,
                       CASE WHEN s.revision_updates >= p_alert_min_updates
                                 AND s.revision_updates >= p_alert_per_article * s.revised_articles
                            THEN 'revisions_per_article' END
                   ], NULL) AS alerts
            FROM per_feed s LEFT JOIN new_bytes b ON b.feed_id = s.feed_id
        ), ranked AS (
            SELECT jsonb_build_object('feed_id', f.id, 'title', f.title, 'url', f.url,
                       'archived', f.archived_at IS NOT NULL,
                       'new_articles', s.new_articles, 'backfill_articles', s.backfill_articles,
                       'revision_updates', s.revision_updates, 'revised_articles', s.revised_articles,
                       'content_changes', s.content_changes,
                       'metadata_only_changes', s.metadata_only_changes,
                       'new_article_bytes', s.new_article_bytes,
                       'alerts', to_jsonb(s.alerts)) AS item,
                   s.new_articles, s.revision_updates, s.new_article_bytes, f.id,
                   cardinality(s.alerts) > 0 AS flagged
            FROM alerted s JOIN driftread.feeds f ON f.id = s.feed_id
        )
        SELECT jsonb_build_object(
            'observed_at', v_now,
            'since', v_since,
            'top_ingest', coalesce((SELECT jsonb_agg(item ORDER BY new_articles DESC, id) FROM (
                SELECT item, new_articles, id FROM ranked WHERE new_articles > 0
                ORDER BY new_articles DESC, id LIMIT p_limit) t), '[]'::jsonb),
            'top_revisions', coalesce((SELECT jsonb_agg(item ORDER BY revision_updates DESC, id) FROM (
                SELECT item, revision_updates, id FROM ranked WHERE revision_updates > 0
                ORDER BY revision_updates DESC, id LIMIT p_limit) t), '[]'::jsonb),
            'top_bytes', coalesce((SELECT jsonb_agg(item ORDER BY new_article_bytes DESC, id) FROM (
                SELECT item, new_article_bytes, id FROM ranked WHERE new_article_bytes > 0
                ORDER BY new_article_bytes DESC, id LIMIT p_limit) t), '[]'::jsonb),
            'flagged_total', (SELECT count(*) FROM ranked WHERE flagged),
            'flagged', coalesce((SELECT jsonb_agg(item ORDER BY new_articles DESC, revision_updates DESC, id) FROM (
                SELECT item, new_articles, revision_updates, id FROM ranked WHERE flagged
                ORDER BY new_articles DESC, revision_updates DESC, id LIMIT p_limit) t), '[]'::jsonb))
    );
END $$;
REVOKE ALL ON FUNCTION driftread.source_ingest_activity(integer, integer, integer, integer, numeric, integer)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION driftread.source_ingest_activity(integer, integer, integer, integer, numeric, integer)
    TO service_role;

NOTIFY pgrst, 'reload schema';
