-- Isolated database only; all fixture data rolls back.
BEGIN;
DO $$
DECLARE
 alice uuid:=gen_random_uuid(); bob uuid:=gen_random_uuid();
 f_main uuid:=gen_random_uuid(); f_mirror uuid:=gen_random_uuid(); f_cat uuid:=gen_random_uuid();
 f_small uuid:=gen_random_uuid(); f_other uuid:=gen_random_uuid(); f_signal uuid:=gen_random_uuid();
 lo uuid; hi uuid;
 r record;
BEGIN
 INSERT INTO auth.users(id) VALUES(alice),(bob);
 INSERT INTO driftread.feeds(id,title,url,participation_mode) VALUES
 (f_main,'main','https://dup-main.invalid/rss','normal'),
 (f_mirror,'mirror','https://dup-mirror.invalid/rss','normal'),
 (f_cat,'category','https://dup-main.invalid/tech/rss','normal'),
 (f_small,'small overlap','https://dup-small.invalid/rss','normal'),
 (f_other,'unrelated','https://dup-other.invalid/rss','normal'),
 (f_signal,'signal copy','https://dup-signal.invalid/rss','signal_only');
 -- main and mirror carry the same ten posts; the category feed carries six of
 -- them; the small feed shares three; the unrelated feed shares none.
 INSERT INTO driftread.articles(feed_id,title,url,published_at,fetched_at)
 SELECT f.id,'post '||g,'https://dup-main.invalid/p/'||g||'#frag-'||f.title,
        '2026-12-01'::timestamptz+g*interval '1 hour','2026-12-10'::timestamptz
 FROM generate_series(1,10) g CROSS JOIN driftread.feeds f
 WHERE f.id IN(f_main,f_mirror,f_signal)
    OR (f.id=f_cat AND g<=6) OR (f.id=f_small AND g<=3);
 INSERT INTO driftread.articles(feed_id,title,url,published_at,fetched_at)
 SELECT f_small,'own '||g,'https://dup-small.invalid/p/'||g,'2026-11-01'::timestamptz+g*interval '1 hour','2026-12-10'
 FROM generate_series(1,7) g;
 INSERT INTO driftread.articles(feed_id,title,url,published_at,fetched_at)
 SELECT f_other,'other '||g,'https://dup-other.invalid/p/'||g,'2026-12-01'::timestamptz+g*interval '1 hour','2026-12-10'
 FROM generate_series(1,10) g;
 INSERT INTO driftread.user_feeds(user_id,feed_id) VALUES
 (alice,f_main),(alice,f_mirror),(alice,f_cat),(alice,f_small),(alice,f_other),(alice,f_signal),
 (bob,f_main),(bob,f_other);

 IF (SELECT count(*) FROM driftread.list_duplicate_subscriptions(alice))<>3 THEN
  RAISE EXCEPTION 'expected exactly main/mirror, main/category and mirror/category';
 END IF;
 lo:=LEAST(f_main,f_mirror); hi:=GREATEST(f_main,f_mirror);
 SELECT * INTO r FROM driftread.list_duplicate_subscriptions(alice) d WHERE d.feed_id=lo AND d.other_feed_id=hi;
 IF r IS NULL OR r.shared<>10 OR r.sample<>10 OR r.other_sample<>10 THEN
  RAISE EXCEPTION 'mirror pair missing or miscounted (fragments must not split a URL)';
 END IF;
 lo:=LEAST(f_main,f_cat); hi:=GREATEST(f_main,f_cat);
 SELECT * INTO r FROM driftread.list_duplicate_subscriptions(alice) d WHERE d.feed_id=lo AND d.other_feed_id=hi;
 IF r IS NULL OR r.shared<>6
  OR (CASE WHEN lo=f_cat THEN r.sample ELSE r.other_sample END)<>6
  OR (CASE WHEN lo=f_main THEN r.sample ELSE r.other_sample END)<>10 THEN
  RAISE EXCEPTION 'subset pair missing or miscounted';
 END IF;
 IF EXISTS(SELECT 1 FROM driftread.list_duplicate_subscriptions(alice) d
   WHERE f_small IN(d.feed_id,d.other_feed_id) OR f_other IN(d.feed_id,d.other_feed_id)
      OR f_signal IN(d.feed_id,d.other_feed_id)) THEN
  RAISE EXCEPTION 'small overlap, unrelated or non-normal feed was flagged';
 END IF;
 IF EXISTS(SELECT 1 FROM driftread.list_duplicate_subscriptions(alice) d WHERE d.feed_id>=d.other_feed_id) THEN
  RAISE EXCEPTION 'pairs must be listed once, lower id first';
 END IF;
 -- Bob shares feeds with alice but only sees pairs among his own subscriptions.
 IF EXISTS(SELECT 1 FROM driftread.list_duplicate_subscriptions(bob)) THEN
  RAISE EXCEPTION 'pairs leaked across users';
 END IF;
END $$;
ROLLBACK;
