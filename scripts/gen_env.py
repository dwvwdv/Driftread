#!/usr/bin/env python3
"""Generate .env with required secrets.

Usage:
    python3 scripts/gen_env.py

Fills in any empty variables in .env (or creates it from .env.example).
SUPABASE_URL / SUPABASE_KEY (service_role) / SUPABASE_ANON_KEY / DATABASE_URL /
SUPABASE_JWT_SECRET must be filled in manually from the Supabase Dashboard.
"""
import os
import re
import secrets


REPO_ROOT = os.path.join(os.path.dirname(__file__), "..")
ENV_FILE = os.path.join(REPO_ROOT, ".env")
ENV_EXAMPLE = os.path.join(REPO_ROOT, ".env.example")

# Feed refresh scheduler knobs. Optional — backend/services/feed_refresh.py
# supplies these same defaults when the variables are absent, so they're
# reported rather than required.
OPTIONAL_REFRESH_DEFAULTS = {
    "FEED_REFRESH_ENABLED": "true",
    "FEED_REFRESH_TICK_SECONDS": "300",
    "FEED_REFRESH_BATCH_SIZE": "50",
    "FEED_REFRESH_CONCURRENCY": "10",
    "DRIFTREAD_STORAGE_LIMIT_MB": "250",
    "FEED_REFRESH_MIN_INTERVAL_MINUTES": "15",
    "FEED_REFRESH_MAX_INTERVAL_MINUTES": "1440",
}

# Autonomous discovery knobs. Same deal as above — backend/services/
# discovery_config.py supplies these defaults — except this loop ships OFF, so
# the reporting below leads with that rather than listing every value.
OPTIONAL_DISCOVERY_DEFAULTS = {
    "FEED_DISCOVERY_ENABLED": "false",
    "FEED_DISCOVERY_TICK_SECONDS": "900",
    "FEED_DISCOVERY_HARVEST_BATCH_SIZE": "10",
    "FEED_DISCOVERY_HARVEST_ARTICLES": "20",
    "FEED_DISCOVERY_HARVEST_INTERVAL_HOURS": "168",
    "FEED_DISCOVERY_HARVEST_MAX_LINKS_PER_FEED": "200",
    "FEED_DISCOVERY_BLOGROLL_ENABLED": "false",
    "FEED_DISCOVERY_DIRECTORY_ENABLED": "false",
    "FEED_DISCOVERY_DIRECTORY_BATCH_SIZE": "3",
    "FEED_DISCOVERY_PROBE_BATCH_SIZE": "20",
    "FEED_DISCOVERY_PROBE_CONCURRENCY": "3",
    "FEED_DISCOVERY_PROBE_MAX_ATTEMPTS": "3",
    "FEED_DISCOVERY_PROBE_RETRY_HOURS": "24",
    "FEED_DISCOVERY_HOST_DELAY_SECONDS": "2",
    "FEED_DISCOVERY_RESPECT_ROBOTS": "true",
    "FEED_DISCOVERY_MAX_FRONTIER_SIZE": "50000",
    "FEED_DISCOVERY_AUTO_PROMOTE_MIN_REFERRERS": "0",
}

# Read by backend/worker.py. Optional, with a code-level default.
# ARTICLE_RETENTION_ENABLED is the exception: docker-compose.yml defaults it to
# true while the code default (worker run outside Compose) stays false, so it is
# reported separately below and never written into .env — an explicit false an
# operator already set must survive every rerun of this script.
# Must match backend/services/retention.py::retention_enabled()
# (tests/test_deploy_defaults.py checks every value against it).
RETENTION_TRUE_VALUES = ("true", "1", "yes", "on")

OPTIONAL_MISC_DEFAULTS = {
    "LOG_LEVEL": "INFO",
    "ARTICLE_RETENTION_DAYS": "14",
    "ARTICLE_RETENTION_BATCH_SIZE": "1000",
    "ARTICLE_RETENTION_INTERVAL_MINUTES": "60",
    # #120: capacity alert / TTL-cap catch-up threshold (api + worker) and the
    # fail-closed switch for administrator-approved VACUUM FULL (api only).
    # backend/services/db_capacity.py and db_maintenance.py hold the defaults.
    "DATABASE_QUOTA_MB": "500",
    "DB_VACUUM_FULL_ENABLED": "false",
}



def jwt_role(token: str) -> str | None:
    """The `role` claim of a legacy Supabase JWT key, without verifying it."""
    import base64
    import json
    parts = token.split(".")
    if len(parts) != 3:
        return None
    try:
        payload = parts[1] + "=" * (-len(parts[1]) % 4)
        return json.loads(base64.urlsafe_b64decode(payload)).get("role")
    except (ValueError, AttributeError):
        return None

def read_env(path: str) -> dict[str, str]:
    result = {}
    with open(path) as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            if "=" in line:
                key, _, val = line.partition("=")
                result[key.strip()] = val.strip()
    return result


def compose_value(raw: str) -> str:
    """The value Docker Compose would interpolate from a .env line's raw text:
    quotes removed, and for unquoted values a whitespace-led `#` comment dropped."""
    raw = raw.strip()
    if raw[:1] in ("'", '"'):
        end = raw.find(raw[0], 1)
        return raw[1:end] if end > 0 else raw[1:]
    return re.split(r"\s+#", raw, maxsplit=1)[0].strip()


def main():
    if not os.path.exists(ENV_FILE):
        import shutil
        shutil.copy(ENV_EXAMPLE, ENV_FILE)
        print(f".env created from .env.example — fill in SUPABASE_URL and SUPABASE_KEY")

    existing = read_env(ENV_FILE)

    generated = {
        "ADMIN_API_KEY": lambda: secrets.token_urlsafe(24),
        "SOURCE_REVIEW_MCP_KEY": lambda: secrets.token_urlsafe(32),
    }

    with open(ENV_FILE) as f:
        lines = f.readlines()
    new_lines = []
    for line in lines:
        stripped = line.strip()
        if stripped and not stripped.startswith("#") and "=" in stripped:
            key, _, val = stripped.partition("=")
            key = key.strip()
            if key in generated and not val.strip():
                value = generated[key]()
                new_lines.append(f"{key}={value}\n")
                print(f"  generated {key}")
            else:
                new_lines.append(line)
        else:
            new_lines.append(line)

    with open(ENV_FILE, "w") as f:
        f.writelines(new_lines)

    # Existing deployments may predate the dedicated review key. Append its
    # variable rather than replacing any configured value; never print secrets.
    if "SOURCE_REVIEW_MCP_KEY" not in existing:
        with open(ENV_FILE, "a") as f:
            f.write("\nSOURCE_REVIEW_MCP_KEY=" + generated["SOURCE_REVIEW_MCP_KEY"]() + "\n")
        print("  generated SOURCE_REVIEW_MCP_KEY")

    if "CATALOG_MANAGEMENT_MCP_KEY" not in existing:
        with open(ENV_FILE, "a") as f:
            f.write("\nCATALOG_MANAGEMENT_MCP_KEY=\n")

    if not existing.get("JEV_API_KEY", "").strip():
        print("\nℹ JEV_API_KEY 未設定；只有啟用 Jev 來源評審時才需要，external agent 不需要此 key。")

    if "SOURCE_REVIEW_OAUTH_BASE_URL" not in existing:
        with open(ENV_FILE, "a") as f:
            f.write("\nSOURCE_REVIEW_OAUTH_BASE_URL=\n")
    if not existing.get("SOURCE_REVIEW_OAUTH_BASE_URL", "").strip():
        print("\nℹ ChatGPT Web MCP 需要 SOURCE_REVIEW_OAUTH_BASE_URL（正式 HTTPS origin）；空白時保留機器 key 認證。")

    PLACEHOLDERS = {
        "SUPABASE_URL": "https://your-project-id.supabase.co",
        "SUPABASE_KEY": "your-service-role-key",
        "SUPABASE_ANON_KEY": "your-anon-key",
        "DATABASE_URL": "postgresql://postgres.[project-ref]:[password]@aws-0-[region].pooler.supabase.com:5432/postgres",
    }

    def is_unset(key: str) -> bool:
        val = existing.get(key, "").strip()
        return not val or val == PLACEHOLDERS.get(key)

    if is_unset("SUPABASE_URL") or is_unset("SUPABASE_KEY") or is_unset("SUPABASE_ANON_KEY"):
        missing = [k for k in ("SUPABASE_URL", "SUPABASE_KEY", "SUPABASE_ANON_KEY") if is_unset(k)]
        print(f"\n⚠ 請手動填入 .env 中的：{', '.join(missing)}")
        print("  Supabase Dashboard → Settings → API")
        if "SUPABASE_KEY" in missing:
            print("  ↳ SUPABASE_KEY 必須是 service_role key（不是 anon key），")
            print("    backend 需要繞過 RLS 進行 admin 寫入。")
        if "SUPABASE_ANON_KEY" in missing:
            print("  ↳ SUPABASE_ANON_KEY 是給瀏覽器用的 anon / publishable key，")
            print("    frontend 容器啟動時會寫入 env.js，不會被編進 JS bundle。")

    anon = existing.get("SUPABASE_ANON_KEY", "").strip()
    if anon and (anon.startswith("sb_secret_") or anon == existing.get("SUPABASE_KEY", "").strip()
                 or jwt_role(anon) == "service_role"):
        print("\n⛔ SUPABASE_ANON_KEY 看起來是 service_role／secret key。")
        print("  frontend 容器會把它寫進每位訪客都讀得到的 env.js，並會拒絕啟動；")
        print("  請改填 anon／publishable key（docs/SECURITY.md #39）。")

    if is_unset("DATABASE_URL"):
        print("\n⚠ 請手動填入 .env 中的：DATABASE_URL")
        print("  Supabase Dashboard → Settings → Database → Connection string (URI)")
        print("  用於 migration、後台驗證與永久刪除；連線角色需可 SET ROLE service_role。")

    if is_unset("SUPABASE_JWT_SECRET"):
        print("\n⚠ 請手動填入 .env 中的：SUPABASE_JWT_SECRET")
        print("  Supabase Dashboard → Settings → API → JWT Settings → JWT Secret")

    if is_unset("MANAGE_OWNER_USER_ID"):
        print("\n⚠ 請手動填入 .env 中的：MANAGE_OWNER_USER_ID")
        print("  後台唯一允許的 Supabase auth.users UUID；空白時拒絕後台登入。")

    # SUPABASE_JWKS_URL is optional — backend/auth.py derives it from
    # SUPABASE_URL when absent, so it's reported rather than required.
    if "SUPABASE_JWKS_URL" not in existing or not existing["SUPABASE_JWKS_URL"].strip():
        print("\nℹ SUPABASE_JWKS_URL 未設定，預設使用")
        print("  ${SUPABASE_URL}/auth/v1/.well-known/jwks.json")
        print("  （只有自架或非標準網域的 Supabase Auth 才需要覆寫）")

    # FEED_REFRESH_ENABLED only gates refresh; it does not stop the worker.
    # Feed refresh scheduler settings. All have code-level defaults (see
    # backend/services/feed_refresh.py), so they're deliberately not part of the
    # missing check above — an unset .env still runs. Just report the effective
    # values so it's clear the scheduler is on and at what cadence.
    if all(k not in existing for k in OPTIONAL_REFRESH_DEFAULTS):
        print("\nℹ 自動抓取排程使用預設值（可在 .env 覆寫，見 .env.example）：")
        for key, default in OPTIONAL_REFRESH_DEFAULTS.items():
            print(f"    {key}={default}")

    # Autonomous discovery. Report the on/off state unconditionally rather than
    # only when nothing is set: whether the crawler is running is the one thing
    # an operator should never have to go digging for.
    discovery_flag = existing.get("FEED_DISCOVERY_ENABLED", "").strip().lower()
    if discovery_flag and discovery_flag not in ("0", "false", "no", "off"):
        print("\n⚠ 自主發現已啟用（FEED_DISCOVERY_ENABLED=%s）。" % discovery_flag)
        print("  這個迴圈會主動對第三方網站發出請求。請確認你已讀過")
        print("  docs/SECURITY.md 的自主發現章節，特別是 DNS rebinding 一節，")
        print("  並在 DISCOVERY_USER_AGENT 帶上聯絡網址。")
    else:
        print("\nℹ 自主發現預設關閉（FEED_DISCOVERY_ENABLED=false）；")
        print("  啟用前請先讀 docs/SECURITY.md。其餘 FEED_DISCOVERY_* 參數")
        print("  也都有預設值，見 .env.example。")

    retention_flag = compose_value(existing.get("ARTICLE_RETENTION_ENABLED", "")).lower()
    if not retention_flag:
        print("\nℹ 舊正文縮減使用 docker-compose.yml 的預設（ARTICLE_RETENTION_ENABLED=true）：")
        print("  worker 每小時縮減一批超過保存天數、未被收藏或稍後讀的舊正文，")
        print("  保留文章 ID、URL、標題、摘要與使用者紀錄。不想啟用請在 .env 設為 false；")
        print("  第一次啟用前先備份並用後台 dry-run 預覽（見 README）。")
    elif retention_flag in RETENTION_TRUE_VALUES:
        print("\nℹ 舊正文縮減已啟用（ARTICLE_RETENTION_ENABLED=%s）。" % retention_flag)
    else:
        print("\nℹ 舊正文縮減已停用（ARTICLE_RETENTION_ENABLED=%s）；" % retention_flag)
        print("  只有 true/1/yes/on 會啟用排程，這個值不會被本腳本改寫。")

    unset_misc = [k for k in OPTIONAL_MISC_DEFAULTS if k not in existing]
    if unset_misc:
        print("\nℹ 其他可選變數使用預設值：")
        for key in unset_misc:
            print(f"    {key}={OPTIONAL_MISC_DEFAULTS[key]}")


if __name__ == "__main__":
    main()
