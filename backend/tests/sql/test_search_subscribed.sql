-- Isolated database only; all fixture data rolls back.
BEGIN;
DO $$
DECLARE
 alice uuid:=gen_random_uuid(); bob uuid:=gen_random_uuid();
 mine uuid:=gen_random_uuid(); paused uuid:=gen_random_uuid(); other uuid:=gen_random_uuid();
 gone uuid:=gen_random_uuid();
 a_mine uuid:=gen_random_uuid(); a_paused uuid:=gen_random_uuid();
 a_other uuid:=gen_random_uuid(); a_gone uuid:=gen_random_uuid();
 ids uuid[];
BEGIN
 INSERT INTO auth.users(id) VALUES(alice),(bob);
 INSERT INTO driftread.feeds(id,title,url,language) VALUES
 (mine,'mine','https://search-mine.invalid/rss','en'),
 (paused,'paused','https://search-paused.invalid/rss','en'),
 (other,'other','https://search-other.invalid/rss','en'),
 (gone,'gone','https://search-gone.invalid/rss','en');
 UPDATE driftread.feeds SET archived_at=now() WHERE id=gone;
 INSERT INTO driftread.articles(id,feed_id,title,url,summary,published_at,fetched_at) VALUES
 (a_mine,mine,'Zebra migration report','https://search-mine.invalid/1','zebra herds','2026-12-10 09:00Z','2026-12-10 10:00Z'),
 (a_paused,paused,'Zebra crossing rules','https://search-paused.invalid/1','zebra lines','2026-12-10 08:00Z','2026-12-10 10:00Z'),
 (a_other,other,'Zebra stripes explained','https://search-other.invalid/1','zebra skin','2026-12-10 07:00Z','2026-12-10 10:00Z'),
 (a_gone,gone,'Zebra archive','https://search-gone.invalid/1','zebra old','2026-12-10 06:00Z','2026-12-10 10:00Z');
 INSERT INTO driftread.user_feeds(user_id,feed_id,muted_at) VALUES
 (alice,mine,NULL),(alice,paused,now()),(alice,gone,NULL),(bob,other,NULL);

 -- The public search sees every non-archived feed.
 IF (SELECT count(*) FROM driftread.search_publications('zebra'))<>3 THEN
  RAISE EXCEPTION 'fixture: public search should match three articles';
 END IF;

 -- Alice's scope: her subscriptions, muted included, archived and bob's feed excluded.
 SELECT array_agg(id ORDER BY id) INTO ids FROM driftread.search_subscribed_publications(alice,'zebra');
 IF ids IS DISTINCT FROM (SELECT array_agg(x ORDER BY x) FROM unnest(ARRAY[a_mine,a_paused]) x) THEN
  RAISE EXCEPTION 'subscribed search returned the wrong articles: %', ids;
 END IF;
 IF (SELECT array_agg(id) FROM driftread.search_subscribed_publications(bob,'zebra'))
    IS DISTINCT FROM ARRAY[a_other] THEN
  RAISE EXCEPTION 'bob should only see his own subscription';
 END IF;
 IF (SELECT count(*) FROM driftread.search_subscribed_publications(alice,'zebra',p_language=>'ja'))<>0 THEN
  RAISE EXCEPTION 'language filter ignored';
 END IF;

 -- Per-user state comes back for the caller.
 INSERT INTO driftread.user_article_reads(user_id,article_id) VALUES(alice,a_mine);
 IF NOT (SELECT is_read FROM driftread.search_subscribed_publications(alice,'zebra') WHERE id=a_mine) THEN
  RAISE EXCEPTION 'read state missing';
 END IF;

 -- Keyset paging walks both rows exactly once.
 SELECT array_agg(id) INTO ids FROM (
  SELECT p1.id FROM driftread.search_subscribed_publications(alice,'zebra',p_limit=>1) p1
  UNION ALL
  SELECT p2.id FROM driftread.search_subscribed_publications(alice,'zebra',p_limit=>1) p1
  CROSS JOIN LATERAL driftread.search_subscribed_publications(alice,'zebra',
    p_cursor_rank=>p1.rank,p_cursor_sort_at=>p1.timeline_at,p_cursor_id=>p1.id,p_limit=>1) p2
 ) s;
 IF cardinality(ids)<>2 OR ids[1]=ids[2] THEN
  RAISE EXCEPTION 'paging broke: %', ids;
 END IF;

 -- No subscriptions, nothing found.
 IF (SELECT count(*) FROM driftread.search_subscribed_publications(gen_random_uuid(),'zebra'))<>0 THEN
  RAISE EXCEPTION 'unknown user found articles';
 END IF;
END $$;
ROLLBACK;
