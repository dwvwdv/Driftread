#!/usr/bin/env python3
"""Post-deploy smoke check for a Driftread deployment.

Run from anywhere after `docker compose up -d` (see docs/RUNBOOK.md):

    python3 scripts/smoke_check.py https://driftread.example

Only GET requests against public pages and endpoints: it writes nothing,
needs no key, and never prints a response body. Standard library only, so
it runs on the host without installing anything. Exits 1 when a check fails.
"""
from __future__ import annotations

import json
import re
import sys
import urllib.error
import urllib.request
from dataclasses import dataclass
from typing import Callable

TIMEOUT_SECONDS = 15
# The same server keys the frontend container refuses to publish
# (frontend/docker-entrypoint.d/15-render-driftread-env.sh).
_SERVER_KEY = re.compile(r"sb_secret_|service_role")


@dataclass
class Response:
    status: int
    body: str


def fetch(url: str) -> Response:
    request = urllib.request.Request(url, headers={"User-Agent": "driftread-smoke-check"})
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as resp:  # noqa: S310 - operator-supplied URL
            return Response(resp.status, resp.read(1_000_000).decode("utf-8", "replace"))
    except urllib.error.HTTPError as exc:
        return Response(exc.code, exc.read(100_000).decode("utf-8", "replace"))


def _json(body: str):
    try:
        return json.loads(body)
    except ValueError:
        return None


def check_frontend(r: Response) -> str | None:
    if r.status != 200:
        return f"HTTP {r.status}"
    return None if "<app-root" in r.body else "回應不是 Driftread 的首頁"


def check_env(r: Response) -> str | None:
    if r.status != 200:
        return f"HTTP {r.status}"
    if _SERVER_KEY.search(r.body):
        return "env.js 裡有伺服器金鑰，立刻換成 anon／publishable key"
    if "supabaseUrl" not in r.body or "${SUPABASE_URL}" in r.body:
        return "env.js 沒有填入 Supabase 設定"
    return None


def check_health(r: Response) -> str | None:
    if r.status != 200:
        return f"HTTP {r.status}"
    data = _json(r.body)
    return None if isinstance(data, dict) and data.get("status") == "ok" else "健康檢查沒有回 ok"


def check_feeds(r: Response) -> str | None:
    if r.status != 200:
        return f"HTTP {r.status}"
    data = _json(r.body)
    return None if isinstance(data, dict) and isinstance(data.get("total"), int) else "回應格式不對"


def check_recommendations(r: Response) -> str | None:
    if r.status not in (200, 429):
        return f"HTTP {r.status}"
    return None if r.status == 429 or isinstance(_json(r.body), list) else "回應格式不對"


def check_robots(r: Response) -> str | None:
    if r.status != 200:
        return f"HTTP {r.status}"
    # nginx answers unknown files with index.html, so an image without the file
    # still says 200: what matters is that it is the rules, not the app.
    if "<app-root" in r.body or "Disallow: /api/" not in r.body:
        return "回應不是 robots.txt 的規則（可能是舊的前端映像）"
    return None


# 43 characters of base64url, the shape of a real token, so the request gets
# past the endpoint's format check; no link is ever issued with this value.
_UNUSED_RSS_TOKEN = "A" * 43


def check_personal_rss(r: Response) -> str | None:
    # nginx has its own location for this path (it keeps the token out of the
    # access log); a mistake there falls through to index.html with a 200.
    if "<app-root" in r.body:
        return "請求沒有轉到 API（檢查前端映像的 nginx 設定）"
    if r.status != 404:
        return f"HTTP {r.status}"
    data = _json(r.body)
    # The endpoint answers an unknown token with "Not found"; FastAPI's own
    # answer for a path with no route is "Not Found".
    if isinstance(data, dict) and data.get("detail") == "Not Found":
        return "API 沒有私人 RSS 端點（可能是舊的後端映像）"
    return None if isinstance(data, dict) else "回應格式不對"


CHECKS: list[tuple[str, str, Callable[[Response], str | None]]] = [
    ("首頁", "/", check_frontend),
    ("前端設定 env.js", "/env.js", check_env),
    ("API 健康檢查", "/api/health", check_health),
    ("信息源目錄", "/api/feeds?page=1&page_size=1", check_feeds),
    ("猜你喜歡", "/api/recommendations?limit=1", check_recommendations),
    ("robots.txt", "/robots.txt", check_robots),
    ("私人 RSS 轉送", f"/api/rss/personal/{_UNUSED_RSS_TOKEN}", check_personal_rss),
]


def run(base: str, fetcher: Callable[[str], Response] = fetch) -> list[tuple[str, str | None]]:
    base = base.rstrip("/")
    results = []
    for name, path, check in CHECKS:
        try:
            problem = check(fetcher(base + path))
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            problem = f"連不上（{type(exc).__name__}）"
        results.append((name, problem))
    return results


def main(argv: list[str]) -> int:
    if len(argv) != 2 or not re.match(r"^https?://", argv[1]):
        print("用法：python3 scripts/smoke_check.py https://你的網址", file=sys.stderr)
        return 2
    results = run(argv[1])
    for name, problem in results:
        print(f"{'OK  ' if problem is None else 'FAIL'} {name}" + (f"：{problem}" if problem else ""))
    return 1 if any(problem for _, problem in results) else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
