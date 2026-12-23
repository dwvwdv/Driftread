"""frontend/docker-entrypoint.d/15-render-driftread-env.sh refuses to put a
server key into the public env.js (docs/SECURITY.md #39).

The script lives with the frontend image but is plain POSIX sh, so it is run
here with the paths pointed at a temp dir. Rendering itself needs envsubst
(gettext), present on CI runners; that one case is skipped without it.
"""
from __future__ import annotations

import base64
import json
import os
import shutil
import subprocess
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[2]
SCRIPT = REPO / "frontend" / "docker-entrypoint.d" / "15-render-driftread-env.sh"
TEMPLATE = REPO / "frontend" / "env.template.js"


def _jwt(role: str) -> str:
    part = lambda data: base64.urlsafe_b64encode(json.dumps(data).encode()).decode().rstrip("=")
    return f'{part({"alg": "HS256", "typ": "JWT"})}.{part({"iss": "supabase", "ref": "abc", "role": role})}.sig'


def _render(tmp_path: Path, key: str) -> subprocess.CompletedProcess:
    env = {
        "PATH": os.environ.get("PATH", ""),
        "SUPABASE_URL": "https://abc.supabase.co",
        "SUPABASE_ANON_KEY": key,
        "DRIFTREAD_ENV_OUT": str(tmp_path / "env.js"),
        "DRIFTREAD_ENV_TEMPLATE": str(TEMPLATE),
    }
    return subprocess.run(["sh", str(SCRIPT)], env=env, capture_output=True, text=True, timeout=10)


@pytest.mark.parametrize("key", ["sb_secret_0123456789abcdef", _jwt("service_role")],
                         ids=["secret-key", "service-role-jwt"])
def test_refuses_to_publish_a_server_key(tmp_path, key):
    result = _render(tmp_path, key)
    assert result.returncode == 1
    assert "refusing to publish" in result.stderr
    # The key itself never reaches the log or the served file.
    assert key not in result.stderr
    assert not (tmp_path / "env.js").exists()


@pytest.mark.skipif(shutil.which("envsubst") is None, reason="envsubst (gettext) not installed")
@pytest.mark.parametrize("key", [_jwt("anon"), "sb_publishable_0123456789abcdef", "not.a.jwt", ""],
                         ids=["anon-jwt", "publishable", "unparseable", "empty"])
def test_renders_browser_keys(tmp_path, key):
    result = _render(tmp_path, key)
    assert result.returncode == 0, result.stderr
    rendered = (tmp_path / "env.js").read_text()
    assert "https://abc.supabase.co" in rendered
    assert f"supabaseAnonKey: '{key}'" in rendered


@pytest.mark.skipif(shutil.which("envsubst") is None, reason="envsubst (gettext) not installed")
def test_rendered_env_js_names_the_key_once_and_is_ascii(tmp_path):
    key = _jwt("anon")
    assert _render(tmp_path, key).returncode == 0
    rendered = (tmp_path / "env.js").read_text(encoding="utf-8")
    # The template's comment used to carry the placeholders too, so the key
    # was printed twice, and an em dash showed as mojibake without a charset.
    assert rendered.count(key) == 1
    assert rendered.isascii()

