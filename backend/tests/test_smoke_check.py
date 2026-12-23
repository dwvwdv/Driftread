import importlib.util
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def _load():
    spec = importlib.util.spec_from_file_location("smoke_check", ROOT / "scripts" / "smoke_check.py")
    module = importlib.util.module_from_spec(spec)
    sys.modules["smoke_check"] = module  # dataclasses look their module up here
    spec.loader.exec_module(module)
    return module


smoke = _load()


def _site(overrides=None):
    pages = {
        "/": smoke.Response(200, "<html><app-root></app-root></html>"),
        "/env.js": smoke.Response(200, "window.__env = { supabaseUrl: 'https://x.supabase.co', supabaseAnonKey: 'sb_publishable_x' };"),
        "/api/health": smoke.Response(200, json.dumps({"status": "ok"})),
        "/api/feeds?page=1&page_size=1": smoke.Response(200, json.dumps({"items": [], "total": 0, "page": 1, "page_size": 1})),
        "/api/recommendations?limit=1": smoke.Response(200, "[]"),
        "/robots.txt": smoke.Response(200, "User-agent: *\nDisallow: /api/\n"),
        "/api/rss/personal/" + "A" * 43: smoke.Response(404, json.dumps({"detail": "Not found"})),
    }
    pages.update(overrides or {})
    seen = []

    def fetcher(url):
        path = url.removeprefix("https://d.example")
        seen.append(path)
        return pages[path]

    return fetcher, seen


def test_a_healthy_deployment_passes_every_check():
    fetcher, seen = _site()
    results = smoke.run("https://d.example/", fetcher)
    assert all(problem is None for _, problem in results)
    assert seen == [path for _, path, _ in smoke.CHECKS]


def test_a_server_key_in_env_js_fails_without_echoing_it():
    fetcher, _ = _site({"/env.js": smoke.Response(200, "window.__env = { supabaseUrl: 'u', supabaseAnonKey: 'sb_secret_abc' };")})
    problem = dict(smoke.run("https://d.example", fetcher))["前端設定 env.js"]
    assert "伺服器金鑰" in problem and "sb_secret_abc" not in problem


def test_unrendered_env_and_failing_api_are_reported():
    fetcher, _ = _site({
        "/env.js": smoke.Response(200, "window.__env = { supabaseUrl: '${SUPABASE_URL}' };"),
        "/api/health": smoke.Response(502, ""),
        "/api/feeds?page=1&page_size=1": smoke.Response(500, ""),
        "/api/recommendations?limit=1": smoke.Response(429, ""),
    })
    results = dict(smoke.run("https://d.example", fetcher))
    assert results["前端設定 env.js"] == "env.js 沒有填入 Supabase 設定"
    assert results["API 健康檢查"] == "HTTP 502"
    assert results["信息源目錄"] == "HTTP 500"
    assert results["猜你喜歡"] is None  # rate limited still means the route is up


def test_connection_errors_are_named_and_main_exits_nonzero(monkeypatch, capsys):
    def refuse(url):
        raise ConnectionRefusedError()

    monkeypatch.setattr(smoke, "fetch", refuse)
    monkeypatch.setattr(smoke, "run", lambda base, fetcher=refuse: [("首頁", "連不上（ConnectionRefusedError）")])
    assert smoke.main(["smoke_check.py", "https://d.example"]) == 1
    assert "FAIL 首頁" in capsys.readouterr().out
    assert smoke.main(["smoke_check.py", "d.example"]) == 2


def test_run_turns_a_refused_connection_into_a_problem():
    def refuse(url):
        raise ConnectionRefusedError()

    results = smoke.run("https://d.example", refuse)
    assert results[0] == ("首頁", "連不上（ConnectionRefusedError）")


def test_robots_served_as_the_spa_is_reported():
    fetcher, _ = _site({"/robots.txt": smoke.Response(200, "<html><app-root></app-root></html>")})
    assert "舊的前端映像" in dict(smoke.run("https://d.example", fetcher))["robots.txt"]



def test_personal_rss_that_reaches_the_spa_or_an_old_api_is_reported():
    path = "/api/rss/personal/" + "A" * 43
    for response, expected in [
        (smoke.Response(200, "<html><app-root></app-root></html>"), "nginx"),
        (smoke.Response(404, json.dumps({"detail": "Not Found"})), "舊的後端"),
        (smoke.Response(500, ""), "HTTP 500"),
    ]:
        fetcher, _ = _site({path: response})
        assert expected in dict(smoke.run("https://d.example", fetcher))["私人 RSS 轉送"]
