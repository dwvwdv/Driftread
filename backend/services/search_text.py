"""中文／日文全文搜尋的查詢改寫，與 migration 20261222120000_cjk_search.sql 的
driftread.cjk_bigram_text() 規則一致（tests/test_cjk_search_postgres.py 比對兩邊）。

索引端把連續的漢字／假名切成重疊的二元詞（「半導體」→「半導 導體」），所以查詢端
要做同一件事，並把一段 CJK 包成片語，websearch_to_tsquery 才會要求二元詞相鄰：
「半導體」→「 "半導 導體" 」→ '半導' <-> '導體'。沒有 CJK 的查詢原樣送出，
websearch 語法（引號片語、開頭的 -、or）照舊。設計與限制見 docs/FEATURES.md 的
「全文搜尋」。
"""
from __future__ import annotations

import html
import re

from services.cjk_fold_data import SIMPLIFIED, TRADITIONAL

_CJK_RANGES = (
    (0x3400, 0x4DBF),
    (0x4E00, 0x9FFF),
    (0xF900, 0xFAFF),
    (0x20000, 0x3134F),
    (0x3041, 0x3096),
    (0x30A1, 0x30FA),
)
_CJK_SINGLES = {0x30FC, 0x3005, 0x3007}  # ー 々 〇


_FOLD = str.maketrans(TRADITIONAL, SIMPLIFIED)


def cjk_fold(text: str) -> str:
    """Same output as driftread.cjk_fold(): Traditional characters replaced by
    Simplified ones, one character for one, so positions in the result match
    positions in `text`. Search folds both the index and the query."""
    return text.translate(_FOLD)


def is_cjk(ch: str) -> bool:
    cp = ord(ch)
    return cp in _CJK_SINGLES or any(lo <= cp <= hi for lo, hi in _CJK_RANGES)


def cjk_bigram_text(text: str) -> str:
    """Same output as driftread.cjk_bigram_text(): each CJK run padded with
    spaces, runs of two or more characters replaced by overlapping bigrams."""
    out: list[str] = []
    run: list[str] = []
    for ch in text + " ":
        if is_cjk(ch):
            run.append(ch)
            continue
        if len(run) == 1:
            out.append(f" {run[0]} ")
        elif run:
            out.append(" " + "".join(f"{a}{b} " for a, b in zip(run, run[1:])))
        run = []
        out.append(ch)
    return "".join(out)[:-1]


_WORD = re.compile(r"\S+")


def _rewrite_word(match: re.Match[str]) -> str:
    word = match.group(0)
    if not any(is_cjk(ch) for ch in word):
        return word
    negate = word.startswith("-")
    expanded = " ".join(cjk_bigram_text(word[1:] if negate else word).split())
    if " " in expanded:
        expanded = f'"{expanded}"'
    return f" {'-' if negate else ''}{expanded} "


def websearch_query(query: str) -> str:
    """Rewrite a websearch_to_tsquery() query so CJK words match the bigram
    index. Text between double quotes is already a phrase, so its CJK runs
    only get the bigram expansion; outside quotes each word holding CJK
    becomes its own phrase. An unclosed quote is treated as running to the
    end, the same as websearch_to_tsquery()."""
    if not any(is_cjk(ch) for ch in query):
        return query
    parts = cjk_fold(query).split('"')
    for i, part in enumerate(parts):
        if i % 2:
            parts[i] = cjk_bigram_text(part)
        else:
            parts[i] = _WORD.sub(_rewrite_word, part)
    return '"'.join(parts)


def cjk_terms(query: str) -> list[str]:
    """CJK runs the query asks for, longest first: what a snippet should show
    highlighted. A word negated with a leading - outside quotes is left out,
    since a result never contains it."""
    terms: set[str] = set()
    for i, part in enumerate(query.split('"')):
        words = [part] if i % 2 else [w for w in part.split() if not w.startswith("-")]
        for word in words:
            run = ""
            for ch in word + " ":
                if is_cjk(ch):
                    run += ch
                elif run:
                    terms.add(run)
                    run = ""
    return sorted(terms, key=len, reverse=True)


def cjk_title_terms(title: str | None, query: str) -> list[str]:
    """The query's CJK terms as they are written in `title`, matched after
    folding: a Traditional query on a Simplified title returns the Simplified
    words, so the frontend can mark them. Only terms that are written
    differently from the query; the frontend already marks the rest."""
    terms = cjk_terms(query)
    if not title or not terms:
        return []
    folded = cjk_fold(title)
    found: dict[str, int] = {}
    for term in terms:
        key = cjk_fold(term)
        start = folded.find(key)
        while start != -1:
            written = title[start:start + len(key)]
            if written != term:
                found.setdefault(written, start)
            start = folded.find(key, start + len(key))
    # In title order, so the result does not depend on set iteration order.
    return sorted(found, key=found.__getitem__)


def cjk_snippet(text: str | None, query: str, *, before: int = 30, width: int = 100) -> str | None:
    """A snippet around the first CJK term of the query in `text`, with each
    term wrapped in <b>…</b> the way ts_headline marks a match.

    ts_headline parses the original text, where a run of Han characters is a
    single word, so it never finds the bigrams the index matched and returns
    the start of the summary unmarked. The text around the match is
    HTML-escaped: the frontend decodes entities and only treats <b> as markup
    (shared/highlight.ts). Returns None when no term occurs in `text`, so the
    caller keeps whatever ts_headline produced."""
    terms = cjk_terms(query)
    if not text or not terms:
        return None
    # Match on folded text, mark the original: folding maps one character to
    # one, so offsets carry over and a Traditional query highlights the
    # Simplified words it found.
    folded = cjk_fold(text)
    terms = sorted({cjk_fold(t) for t in terms}, key=len, reverse=True)
    hits = [folded.find(t) for t in terms if t in folded]
    if not hits:
        return None
    start = max(0, min(hits) - before)
    end = min(len(text), start + width)
    window = text[start:end]
    pattern = re.compile("|".join(map(re.escape, terms)))
    out: list[str] = ["…" if start else ""]
    last = 0
    for match in pattern.finditer(folded[start:end]):
        out.append(html.escape(window[last:match.start()], quote=False))
        out.append(f"<b>{html.escape(window[match.start():match.end()], quote=False)}</b>")
        last = match.end()
    out.append(html.escape(window[last:], quote=False))
    out.append("…" if end < len(text) else "")
    return "".join(out)
