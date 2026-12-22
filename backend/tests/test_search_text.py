"""services/search_text.py 的查詢改寫（SQL 端的一致性在 test_cjk_search_postgres.py）。"""
import pytest

from services.search_text import cjk_bigram_text, cjk_snippet, cjk_terms, websearch_query


@pytest.mark.parametrize("text,expected", [
    ("", ""),
    ("abc", "abc"),
    ("貓", " 貓 "),
    ("半導體", " 半導 導體 "),
    ("黑貓，白狗", " 黑貓 ， 白狗 "),
    ("iPhone手機", "iPhone 手機 "),
])
def test_bigram_text(text, expected):
    assert cjk_bigram_text(text) == expected


@pytest.mark.parametrize("query,expected", [
    ("hello world", "hello world"),            # untouched without CJK
    ("-spam or eggs", "-spam or eggs"),
    ("半導體", ' "半導 導體" '),
    ("貓", " 貓 "),
    ("-半導體", ' -"半導 導體" '),
    ('"台灣半導體"', '" 台灣 灣半 半導 導體 "'),  # already a phrase: bigrams only
    ("東京タワー", ' "東京 京タ タワ ワー" '),
    ('a"未關閉', 'a" 未關 關閉 '),              # an unclosed quote runs to the end
])
def test_websearch_query(query, expected):
    assert websearch_query(query) == expected


def test_terms_skip_negated_words_and_keep_phrases():
    assert cjk_terms('半導體 -黑貓 "東京タワー" iPhone手機 plain') == ["東京タワー", "半導體", "手機"]


def test_snippet_windows_marks_and_escapes():
    text = "前言" * 30 + "台灣半導體產業，半導體<出口>" + "結語" * 60
    snippet = cjk_snippet(text, "半導體")
    assert snippet.startswith("…") and snippet.endswith("…")
    assert snippet.count("<b>半導體</b>") == 2
    assert "&lt;出口&gt;" in snippet and "<出口>" not in snippet


@pytest.mark.parametrize("text,query", [(None, "半導體"), ("english only", "半導體"), ("半導體", "english")])
def test_snippet_is_none_without_a_cjk_hit(text, query):
    assert cjk_snippet(text, query) is None
