-- Isolated database only; all fixture data rolls back.
BEGIN;
DO $$
DECLARE
 alice uuid:=gen_random_uuid(); bob uuid:=gen_random_uuid();
 f uuid:=gen_random_uuid(); tech uuid;
 a_crypto uuid:=gen_random_uuid(); a_garden uuid:=gen_random_uuid();
 a_upper uuid:=gen_random_uuid(); a_pct uuid:=gen_random_uuid(); a_like uuid:=gen_random_uuid();
 n bigint;
BEGIN
 INSERT INTO auth.users(id) VALUES(alice),(bob);
 INSERT INTO driftread.user_folders(user_id,name,position) VALUES(alice,'Tech',0) RETURNING id INTO tech;
 INSERT INTO driftread.feeds(id,title,url) VALUES(f,'mixed','https://mute-mixed.invalid/rss');
 INSERT INTO driftread.articles(id,feed_id,title,url,published_at,fetched_at) VALUES
 (a_crypto,f,'Crypto news today','https://mute-mixed.invalid/1','2026-12-10 09:00Z','2026-12-10 10:00Z'),
 (a_garden,f,'Gardening tips','https://mute-mixed.invalid/2','2026-12-10 08:00Z','2026-12-10 10:00Z'),
 (a_upper,f,'Why CRYPTO crashed','https://mute-mixed.invalid/3','2026-12-10 07:00Z','2026-12-10 10:00Z'),
 (a_pct,f,'Sale: 50%_off everything','https://mute-mixed.invalid/4','2026-12-10 06:00Z','2026-12-10 10:00Z'),
 (a_like,f,'Sale: 50 percent off','https://mute-mixed.invalid/5','2026-12-10 05:00Z','2026-12-10 10:00Z');
 INSERT INTO driftread.user_feeds(user_id,feed_id,folder_id) VALUES(alice,f,tech),(bob,f,NULL);

 IF (SELECT count(*) FROM driftread.list_reading_publications(alice))<>5 THEN
  RAISE EXCEPTION 'without keywords nothing is hidden';
 END IF;

 INSERT INTO driftread.user_mute_keywords(user_id,keyword) VALUES(alice,'crypto'),(alice,'50%_off');
 -- Case-insensitive, and % / _ are plain characters rather than LIKE wildcards.
 IF (SELECT array_agg(id) FROM driftread.list_reading_publications(alice))
    IS DISTINCT FROM ARRAY[a_garden,a_like] THEN
  RAISE EXCEPTION 'keyword mute hid the wrong articles';
 END IF;
 IF (SELECT array_agg(id) FROM driftread.list_reading_publications_by_folder(alice,p_folder_id=>tech))
    IS DISTINCT FROM ARRAY[a_garden,a_like] THEN
  RAISE EXCEPTION 'folder stream ignored keyword mute';
 END IF;
 IF (SELECT unread_count FROM driftread.reading_stream_unread_counts(alice) WHERE feed_id=f)<>2 THEN
  RAISE EXCEPTION 'unread count still includes muted articles';
 END IF;
 -- Someone else's keywords never hide anything from bob.
 IF (SELECT count(*) FROM driftread.list_reading_publications(bob))<>5
  OR (SELECT unread_count FROM driftread.reading_stream_unread_counts(bob) WHERE feed_id=f)<>5 THEN
  RAISE EXCEPTION 'keywords leaked across users';
 END IF;
 -- Scoped mark-all still reaches the hidden articles, so unmuting later does not
 -- surface a pile of old unread posts.
 SELECT marked INTO n FROM driftread.mark_reading_stream_read(alice,f,NULL);
 IF n<>5 THEN RAISE EXCEPTION 'mark-all should include hidden articles, marked %', n; END IF;

 BEGIN
  INSERT INTO driftread.user_mute_keywords(user_id,keyword) VALUES(alice,'CRYPTO');
  RAISE EXCEPTION 'duplicate keyword (case-insensitive) was accepted';
 EXCEPTION WHEN unique_violation THEN NULL;
 END;
 BEGIN
  INSERT INTO driftread.user_mute_keywords(user_id,keyword) VALUES(alice,' padded ');
  RAISE EXCEPTION 'untrimmed keyword was accepted';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
END $$;
ROLLBACK;
