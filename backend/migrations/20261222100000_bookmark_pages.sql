-- Keyset pages of the caller's bookmarks (GET /me/bookmarks/page).
--
-- list_bookmark_publications returns the whole list with no LIMIT, so the
-- saved-articles page grew with every bookmark and, past the PostgREST row
-- cap, silently stopped at the cap. A new function name instead of extra
-- parameters keeps the old signature intact, so the legacy GET /me/bookmarks
-- keeps working and a ledger replay never needs a DROP.
-- The sort key (created_at, article_id) is served by
-- user_bookmarks_user_type_created_idx (migration 013); article_id only
-- breaks ties between bookmarks saved in the same instant.
CREATE OR REPLACE FUNCTION driftread.list_bookmark_publications_page(
  p_user_id uuid,
  p_bookmark_type text,
  p_cursor_created_at timestamptz DEFAULT NULL,
  p_cursor_article_id uuid DEFAULT NULL,
  p_limit int DEFAULT 50)
RETURNS TABLE(id uuid, feed_id uuid, title text, url text, summary text, author text,
  published_at timestamptz, timeline_at timestamptz, discovered_at timestamptz,
  backfill boolean, backfill_reason text, current_revision_id uuid, bookmarked_at timestamptz)
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT a.id,a.feed_id,a.title,a.url,a.summary,a.author,a.published_at,a.timeline_at,a.discovered_at,
        a.backfill,a.backfill_reason,a.current_revision_id,b.created_at
 FROM driftread.user_bookmarks b JOIN driftread.article_publications a ON a.id=b.article_id
 WHERE b.user_id=p_user_id AND b.bookmark_type=p_bookmark_type
   AND (p_cursor_created_at IS NULL
        OR (b.created_at,b.article_id) < (p_cursor_created_at,p_cursor_article_id))
 ORDER BY b.created_at DESC, b.article_id DESC
 LIMIT least(greatest(coalesce(p_limit,50),1),100)
$$;

REVOKE ALL ON FUNCTION driftread.list_bookmark_publications_page(uuid,text,timestamptz,uuid,int) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION driftread.list_bookmark_publications_page(uuid,text,timestamptz,uuid,int) TO service_role;

NOTIFY pgrst, 'reload schema';
