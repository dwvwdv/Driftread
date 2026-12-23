"""中文／日文二元切詞搜尋，對真 PostgreSQL 驗證（migration
20261222120000_cjk_search.sql 與 services/search_text.py）。"""
from pathlib import Path
from uuid import uuid4

import psycopg2
import pytest

from services.search_text import cjk_bigram_text, websearch_query
from tests.test_postgres_lifecycle import connection, pg_database, scalar

MIGRATION = Path(__file__).parents[1] / "migrations/20261222120000_cjk_search.sql"
TITLE_WEIGHT = Path(__file__).parents[1] / "migrations/20261222130000_search_title_weight.sql"

SAMPLES = [
    "",
    "plain english only",
    "台灣半導體產業發展",
    "貓",
    "黑貓，白狗。",
    "iPhone手機 2026年發表",
    "東京タワーへ行きました",
    "々〇ー混在",
    "𠀋𡈽 擴充 B",
    "한국어 텍스트",
    "末尾是中文",
    "  多個  空白  ",
]


def test_python_rewrite_matches_sql_bigrams(pg_database):
    with connection(pg_database, "service_role") as conn:
        for text in SAMPLES:
            assert scalar(conn, "SELECT driftread.cjk_bigram_text(%s)", (text,)) == cjk_bigram_text(text), text
        assert scalar(conn, "SELECT driftread.cjk_bigram_text(NULL)") == ""


def _article(conn, title, summary=""):
    feed = scalar(conn, "INSERT INTO driftread.feeds(title,url,description) VALUES(%s,%s,%s) RETURNING id",
                  ("來源", f"https://{uuid4().hex}.example/rss", "專門寫半導體與晶片的部落格"))
    scalar(conn, "INSERT INTO driftread.articles(feed_id,url,title,summary) VALUES(%s,%s,%s,%s) RETURNING id",
           (feed, f"https://{uuid4().hex}.example/a", title, summary))
    return feed


def _matches(conn, column, query):
    table = "driftread.articles" if column == "article" else "driftread.feeds"
    return scalar(conn, f"""SELECT count(*) FROM {table} t
        WHERE t.search_vector @@ websearch_to_tsquery('simple', %s)""", (websearch_query(query),))


@pytest.mark.parametrize("query,expected", [
    ("半導體", 1),          # middle of a run: the bug this migration fixes
    ("台灣半導體產業發展", 1),
    ("貓", 1),             # single character finds 黑貓
    ("半導體 -黑貓", 1),
    ("-半導體", 1),         # only the 黑貓 article is left
    ('"導體產業"', 1),
    ("台灣 產業", 1),
    ('"台灣 產業"', 0),     # a phrase needs the bigrams next to each other
    ("iPhone手機", 1),
    ("iphone", 1),
    ("東京タワー", 1),
    ("大阪", 0),
])
def test_articles_match_cjk_words_inside_runs(pg_database, query, expected):
    with connection(pg_database) as conn:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM driftread.feeds")
        _article(conn, "台灣半導體產業發展", "iPhone手機明年發表")
        _article(conn, "黑貓日記", "東京タワーへ行きました")
        assert _matches(conn, "article", query) == expected
        conn.rollback()


def test_feed_search_and_ranked_rpc_use_the_bigram_index(pg_database):
    with connection(pg_database) as conn:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM driftread.feeds")
        _article(conn, "台灣半導體產業發展")
        assert _matches(conn, "feed", "晶片") == 1
        rows = scalar(conn, """SELECT count(*) FROM driftread.search_publications(%s, NULL)""",
                      (websearch_query("半導體"),))
        assert rows == 1
        conn.rollback()


def test_migration_replays_and_helpers_stay_service_role_only(pg_database):
    with connection(pg_database) as conn:
        with conn.cursor() as cur:
            cur.execute(MIGRATION.read_text())
            cur.execute(MIGRATION.read_text())
            # Put back the later definition so the rest of the session tests it.
            cur.execute(TITLE_WEIGHT.read_text())
        assert scalar(conn, "SELECT count(*) FROM driftread.article_publications") >= 0
        conn.rollback()
    with connection(pg_database, "anon") as conn:
        with pytest.raises(psycopg2.errors.InsufficientPrivilege):
            scalar(conn, "SELECT driftread.cjk_bigram_text('中文')")


def test_title_matches_rank_above_summary_only_matches(pg_database):
    with connection(pg_database) as conn:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM driftread.feeds")
            cur.execute(TITLE_WEIGHT.read_text())
            cur.execute(TITLE_WEIGHT.read_text())  # replays cleanly
        _article(conn, "今日新聞摘要", "雜談幾件事，最後提到半導體")
        _article(conn, "半導體產業的下一步", "雜談")
        rows = []
        with conn.cursor() as cur:
            cur.execute("SELECT title FROM driftread.search_publications(%s, NULL)", (websearch_query("半導體"),))
            rows = [r[0] for r in cur.fetchall()]
        assert rows == ["半導體產業的下一步", "今日新聞摘要"]
        # English and the feed search get the same treatment.
        _article(conn, "weekly notes", "a short mention of rust at the end")
        _article(conn, "Rust in production", "notes")
        with conn.cursor() as cur:
            cur.execute("SELECT title FROM driftread.search_publications('rust', NULL)")
            assert [r[0] for r in cur.fetchall()] == ["Rust in production", "weekly notes"]
            cur.execute("""INSERT INTO driftread.feeds(title,url,description)
                VALUES ('晶片週報', 'https://chip.example/rss', '雜談'),
                       ('雜誌', 'https://misc.example/rss', '偶爾聊晶片')""")
            cur.execute("SELECT title FROM driftread.search_feeds(%s, NULL)", (websearch_query("晶片"),))
            titles = [r[0] for r in cur.fetchall()]
        assert titles.index("晶片週報") < titles.index("雜誌")
        conn.rollback()


def test_python_fold_matches_sql_fold(pg_database):
    from services.cjk_fold_data import TRADITIONAL
    from services.search_text import cjk_fold

    with connection(pg_database, "service_role") as conn:
        # The whole table in one go, plus the ordinary samples.
        for text in [TRADITIONAL, *SAMPLES]:
            assert scalar(conn, "SELECT driftread.cjk_fold(%s)", (text,)) == cjk_fold(text), text[:20]
        assert scalar(conn, "SELECT driftread.cjk_fold(NULL)") is None


@pytest.mark.parametrize("query,expected", [
    ("半導體", 1),      # Traditional query, Simplified article
    ("半导体", 1),
    ("臺灣", 1),        # variant form folds too
    ("密碼學", 1),
    ("軟件", 0),        # vocabulary differences are out of scope
])
def test_traditional_and_simplified_find_each_other(pg_database, query, expected):
    with connection(pg_database) as conn:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM driftread.feeds")
        _article(conn, "台湾半导体与密码学", "简体中文的摘要")
        assert _matches(conn, "article", query) == expected
        conn.rollback()
