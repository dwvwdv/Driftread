-- Isolated database only; all fixture data rolls back.
BEGIN;
DO $$
DECLARE
 alice uuid:=gen_random_uuid(); bob uuid:=gen_random_uuid();
 tech uuid; news uuid; bob_folder uuid;
 f_tech uuid:=gen_random_uuid(); f_news uuid:=gen_random_uuid(); f_loose uuid:=gen_random_uuid();
 a_tech uuid:=gen_random_uuid(); a_news uuid:=gen_random_uuid(); a_loose uuid:=gen_random_uuid();
 n bigint;
BEGIN
 INSERT INTO auth.users(id) VALUES(alice),(bob);
 INSERT INTO driftread.user_folders(user_id,name,position) VALUES(alice,'Tech',0) RETURNING id INTO tech;
 INSERT INTO driftread.user_folders(user_id,name,position) VALUES(alice,'News',1) RETURNING id INTO news;
 INSERT INTO driftread.user_folders(user_id,name,position) VALUES(bob,'Bob only',0) RETURNING id INTO bob_folder;
 INSERT INTO driftread.feeds(id,title,url) VALUES
 (f_tech,'tech source','https://folder-tech.invalid/rss'),
 (f_news,'news source','https://folder-news.invalid/rss'),
 (f_loose,'loose source','https://folder-loose.invalid/rss');
 INSERT INTO driftread.articles(id,feed_id,title,url,published_at,fetched_at) VALUES
 (a_tech,f_tech,'tech post','https://folder-tech.invalid/a','2026-12-10 09:00Z','2026-12-10 10:00Z'),
 (a_news,f_news,'news post','https://folder-news.invalid/a','2026-12-10 08:00Z','2026-12-10 10:00Z'),
 (a_loose,f_loose,'loose post','https://folder-loose.invalid/a','2026-12-10 07:00Z','2026-12-10 10:00Z');
 INSERT INTO driftread.user_feeds(user_id,feed_id,folder_id) VALUES
 (alice,f_tech,tech),(alice,f_news,news),(alice,f_loose,NULL),(bob,f_tech,bob_folder);

 -- Without a folder the new RPC returns exactly what the original one does.
 IF (SELECT array_agg(id) FROM driftread.list_reading_publications_by_folder(alice))
    IS DISTINCT FROM (SELECT array_agg(id) FROM driftread.list_reading_publications(alice))
  OR (SELECT array_agg(id) FROM driftread.list_reading_publications_by_folder(alice,p_unread_only=>true,p_limit=>2))
    IS DISTINCT FROM (SELECT array_agg(id) FROM driftread.list_reading_publications(alice,NULL,true,NULL,NULL,2))
  OR (SELECT array_agg(id) FROM driftread.list_reading_publications(alice)) IS DISTINCT FROM ARRAY[a_tech,a_news,a_loose] THEN
  RAISE EXCEPTION 'folder RPC drifted from the original stream';
 END IF;
 IF (SELECT array_agg(id) FROM driftread.list_reading_publications_by_folder(alice,p_folder_id=>tech))
    IS DISTINCT FROM ARRAY[a_tech] THEN
  RAISE EXCEPTION 'folder filter did not narrow to its subscriptions';
 END IF;
 IF (SELECT array_agg(id) FROM driftread.list_reading_publications_by_folder(alice,p_unfiled=>true))
    IS DISTINCT FROM ARRAY[a_loose] THEN
  RAISE EXCEPTION 'unfiled filter did not narrow to subscriptions without a folder';
 END IF;
 -- Someone else's folder id never reaches their subscriptions.
 IF EXISTS(SELECT 1 FROM driftread.list_reading_publications_by_folder(alice,p_folder_id=>bob_folder)) THEN
  RAISE EXCEPTION 'foreign folder leaked rows';
 END IF;
 -- Feed and folder filters combine.
 IF EXISTS(SELECT 1 FROM driftread.list_reading_publications_by_folder(alice,p_feed_id=>f_tech,p_folder_id=>news)) THEN
  RAISE EXCEPTION 'feed outside the folder matched';
 END IF;
 SELECT marked INTO n FROM driftread.mark_reading_stream_read_by_folder(alice,p_folder_id=>news);
 IF n<>1 OR NOT EXISTS(SELECT 1 FROM driftread.user_article_reads WHERE user_id=alice AND article_id=a_news)
  OR EXISTS(SELECT 1 FROM driftread.user_article_reads WHERE user_id=alice AND article_id IN(a_tech,a_loose)) THEN
  RAISE EXCEPTION 'folder mark-all touched the wrong articles';
 END IF;
 SELECT marked INTO n FROM driftread.mark_reading_stream_read_by_folder(alice,p_folder_id=>bob_folder);
 IF n<>0 THEN RAISE EXCEPTION 'foreign folder mark-all marked rows'; END IF;
 SELECT marked INTO n FROM driftread.mark_reading_stream_read_by_folder(alice,p_unfiled=>true);
 IF n<>1 OR NOT EXISTS(SELECT 1 FROM driftread.user_article_reads WHERE user_id=alice AND article_id=a_loose)
  OR EXISTS(SELECT 1 FROM driftread.user_article_reads WHERE user_id=alice AND article_id=a_tech)
  OR EXISTS(SELECT 1 FROM driftread.user_article_reads WHERE user_id=bob) THEN
  RAISE EXCEPTION 'unfiled mark-all touched the wrong articles';
 END IF;
END $$;
ROLLBACK;
