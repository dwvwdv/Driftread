"""services/search_text.py 的查詢改寫（SQL 端的一致性在 test_cjk_search_postgres.py）。"""
import pytest

from services.search_text import cjk_bigram_text, websearch_query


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
