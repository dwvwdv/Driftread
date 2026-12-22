-- Isolated database only; all fixture data rolls back.
BEGIN;
DO $$
DECLARE
 alice uuid:=gen_random_uuid(); bob uuid:=gen_random_uuid();
 f uuid:=gen_random_uuid(); gone uuid:=gen_random_uuid();
 a1 uuid:=gen_random_uuid(); a2 uuid:=gen_random_uuid(); a3 uuid:=gen_random_uuid();
 a_gone uuid:=gen_random_uuid();
 ids uuid[]; last record;
BEGIN
 INSERT INTO auth.users(id) VALUES(alice),(bob);
 INSERT INTO driftread.feeds(id,title,url,language) VALUES
 (f,'f','https://bookmark-pages.invalid/rss','en'),
 (gone,'gone','https://bookmark-pages-gone.invalid/rss','en');
 UPDATE driftread.feeds SET archived_at=now() WHERE id=gone;
 INSERT INTO driftread.articles(id,feed_id,title,url,published_at,fetched_at) VALUES
 (a1,f,'one','https://bookmark-pages.invalid/1','2026-12-01Z','2026-12-01Z'),
 (a2,f,'two','https://bookmark-pages.invalid/2','2026-12-02Z','2026-12-02Z'),
 (a3,f,'three','https://bookmark-pages.invalid/3','2026-12-03Z','2026-12-03Z'),
 (a_gone,gone,'gone','https://bookmark-pages-gone.invalid/1','2026-12-04Z','2026-12-04Z');
 -- a2 and a3 share created_at: the article id must break the tie.
 INSERT INTO driftread.user_bookmarks(user_id,article_id,bookmark_type,created_at) VALUES
 (alice,a1,'favorite','2026-12-10 10:00Z'),
 (alice,a2,'favorite','2026-12-11 10:00Z'),
 (alice,a3,'favorite','2026-12-11 10:00Z'),
 (alice,a1,'read_later','2026-12-12 10:00Z'),
 (bob,a2,'favorite','2026-12-13 10:00Z');

 -- Same rows and order as the unpaged function.
 SELECT array_agg(id) INTO ids FROM driftread.list_bookmark_publications_page(alice,'favorite');
 IF ids IS DISTINCT FROM (SELECT array_agg(id) FROM driftread.list_bookmark_publications(alice,'favorite')) THEN
  RAISE EXCEPTION 'page order differs from the list: %', ids;
 END IF;
 IF cardinality(ids)<>3 OR ids[3]<>a1 THEN
  RAISE EXCEPTION 'expected three favourites, oldest last: %', ids;
 END IF;

 -- Walk one row at a time: every bookmark exactly once, tie included.
 ids:=ARRAY[]::uuid[];
 SELECT * INTO last FROM driftread.list_bookmark_publications_page(alice,'favorite',p_limit=>1);
 WHILE last.id IS NOT NULL LOOP
  ids:=ids||last.id;
  IF cardinality(ids)>5 THEN RAISE EXCEPTION 'paging loops: %', ids; END IF;
  SELECT * INTO last FROM driftread.list_bookmark_publications_page(alice,'favorite',
    p_cursor_created_at=>last.bookmarked_at,p_cursor_article_id=>last.id,p_limit=>1);
 END LOOP;
 IF ids IS DISTINCT FROM (SELECT array_agg(id) FROM driftread.list_bookmark_publications(alice,'favorite')) THEN
  RAISE EXCEPTION 'keyset walk differs: %', ids;
 END IF;

 -- Type and owner scoping.
 IF (SELECT array_agg(id) FROM driftread.list_bookmark_publications_page(alice,'read_later')) IS DISTINCT FROM ARRAY[a1] THEN
  RAISE EXCEPTION 'read_later scope wrong';
 END IF;
 IF (SELECT array_agg(id) FROM driftread.list_bookmark_publications_page(bob,'favorite')) IS DISTINCT FROM ARRAY[a2] THEN
  RAISE EXCEPTION 'bob should see only his bookmark';
 END IF;

 -- Limit is clamped to 1..100.
 IF (SELECT count(*) FROM driftread.list_bookmark_publications_page(alice,'favorite',p_limit=>0))<>1 THEN
  RAISE EXCEPTION 'limit floor ignored';
 END IF;

 -- Archived-source articles follow the publication layer like the list does.
 INSERT INTO driftread.user_bookmarks(user_id,article_id,bookmark_type) VALUES(alice,a_gone,'favorite');
 IF (SELECT count(*) FROM driftread.list_bookmark_publications_page(alice,'favorite'))
    <>(SELECT count(*) FROM driftread.list_bookmark_publications(alice,'favorite')) THEN
  RAISE EXCEPTION 'page and list disagree on archived sources';
 END IF;
END $$;
ROLLBACK;
