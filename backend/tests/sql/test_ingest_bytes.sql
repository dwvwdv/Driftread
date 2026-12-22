-- Isolated database only; all fixture data rolls back.
BEGIN;
DO $$
DECLARE
    v_wire uuid := gen_random_uuid();
    v_essay uuid := gen_random_uuid();
    v_old uuid;
    v_result jsonb;
    v_essay_bytes bigint;
    v_wire_bytes bigint;
BEGIN
    INSERT INTO driftread.feeds(id, title, url) VALUES
        (v_wire, 'wire', 'https://ingest-bytes-wire.invalid/rss'),
        (v_essay, 'essay', 'https://ingest-bytes-essay.invalid/rss');
    -- Wire: three short items. Essays: one long body, incompressible enough
    -- that it outweighs all three wire items.
    INSERT INTO driftread.articles(feed_id, title, url, summary, fetched_at)
    SELECT v_wire, 'wire ' || i, 'https://ingest-bytes-wire.invalid/' || i, 'short', now()
    FROM generate_series(1, 3) i;
    INSERT INTO driftread.articles(feed_id, title, url, content, fetched_at)
    VALUES (v_essay, 'essay', 'https://ingest-bytes-essay.invalid/1',
            (SELECT string_agg(md5(i::text), '') FROM generate_series(1, 400) i), now());
    -- An old article revised in the window is not new: it adds no bytes.
    INSERT INTO driftread.articles(feed_id, title, url, content, fetched_at)
    VALUES (v_wire, 'legacy', 'https://ingest-bytes-wire.invalid/old',
            repeat('x', 5000), now() - interval '3 days')
    RETURNING id INTO v_old;
    UPDATE driftread.articles SET title = 'legacy v2' WHERE id = v_old;

    SELECT sum(coalesce(pg_column_size(content),0) + coalesce(pg_column_size(summary),0)
               + coalesce(pg_column_size(title),0))
      INTO v_wire_bytes FROM driftread.articles WHERE feed_id = v_wire AND id <> v_old;
    SELECT pg_column_size(content) + pg_column_size(title)
      INTO v_essay_bytes FROM driftread.articles WHERE feed_id = v_essay;

    v_result := driftread.source_ingest_activity(24, 10, 500, 200, 3.0, 30);
    IF jsonb_array_length(v_result->'top_bytes') <> 2 THEN
        RAISE EXCEPTION 'top_bytes: %', v_result->'top_bytes';
    END IF;
    IF (v_result->'top_bytes'->0->>'feed_id')::uuid <> v_essay
       OR (v_result->'top_bytes'->0->>'new_article_bytes')::bigint <> v_essay_bytes THEN
        RAISE EXCEPTION 'essays should lead by stored bytes: %', v_result->'top_bytes';
    END IF;
    IF (v_result->'top_bytes'->1->>'new_article_bytes')::bigint <> v_wire_bytes THEN
        RAISE EXCEPTION 'wire bytes exclude the revised old article: % vs %',
            v_result->'top_bytes'->1, v_wire_bytes;
    END IF;
    -- Counts still rank by article count; every item carries the bytes.
    IF (v_result->'top_ingest'->0->>'feed_id')::uuid <> v_wire
       OR (v_result->'top_ingest'->0->>'new_article_bytes')::bigint <> v_wire_bytes THEN
        RAISE EXCEPTION 'top_ingest: %', v_result->'top_ingest';
    END IF;
    IF jsonb_array_length(driftread.source_ingest_activity(24, 1, 500, 200, 3.0, 30)->'top_bytes') <> 1 THEN
        RAISE EXCEPTION 'limit ignored for top_bytes';
    END IF;
END $$;
ROLLBACK;
