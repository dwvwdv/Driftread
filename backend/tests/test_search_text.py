"""services/search_text.py 的查詢改寫（SQL 端的一致性在 test_cjk_search_postgres.py）。"""
import pytest

from services.search_text import cjk_bigram_text, cjk_fold, cjk_snippet, cjk_terms, websearch_query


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
    # CJK is folded to Simplified first, the same as the index.
    ("半導體", ' "半导 导体" '),
    ("貓", " 猫 "),
    ("-半導體", ' -"半导 导体" '),
    ('"台灣半導體"', '" 台湾 湾半 半导 导体 "'),  # already a phrase: bigrams only
    ("東京タワー", ' "东京 京タ タワ ワー" '),
    ('a"未關閉', 'a" 未关 关闭 '),              # an unclosed quote runs to the end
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


def test_fold_maps_traditional_to_simplified_one_character_each():
    assert cjk_fold("臺灣半導體 iPhone 東京タワー") == "台湾半导体 iPhone 东京タワー"
    assert cjk_fold("半导体") == "半导体"
    text = "偽造𠀋軟體"
    assert len(cjk_fold(text)) == len(text)


def test_traditional_query_highlights_simplified_text():
    snippet = cjk_snippet("科技爱好者周刊：半导体与密码学", "半導體")
    assert snippet == "科技爱好者周刊：<b>半导体</b>与密码学"


def test_title_terms_are_the_matching_words_as_written():
    from services.search_text import cjk_title_terms

    title = "台湾半导体与密码学：半导体出口"
    assert cjk_title_terms(title, "半導體 密碼學") == ["半导体", "密码学"]
    # Written the same as the query: the frontend marks those already.
    assert cjk_title_terms("半導體產業", "半導體") == []
    assert cjk_title_terms(None, "半導體") == []
    assert cjk_title_terms(title, "english") == []
