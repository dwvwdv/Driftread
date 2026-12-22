#!/bin/sh
# Runs as part of the official nginx image's own entrypoint, which execs
# every executable script under /docker-entrypoint.d/ (in name order) before
# starting nginx — see /docker-entrypoint.sh in the base image. No custom
# ENTRYPOINT/CMD needed for that: dropping a script here is the documented
# extension point.
#
# Renders window.__env from this container's SUPABASE_URL / SUPABASE_ANON_KEY
# so the one published GHCR image can point at any Supabase project without a
# rebuild. See frontend/src/app/services/runtime-config.ts for the read side.
#
# env.js is served to every visitor, so a server key pasted into
# SUPABASE_ANON_KEY by mistake would be published to the whole internet.
# Refuse to start instead: a secret key (sb_secret_…) or a legacy JWT whose
# role is service_role. See docs/SECURITY.md #39.
set -eu

out="${DRIFTREAD_ENV_OUT:-/usr/share/nginx/html/env.js}"
template="${DRIFTREAD_ENV_TEMPLATE:-/etc/driftread/env.template.js}"
tmp="${out}.tmp"
key="${SUPABASE_ANON_KEY:-}"

refuse() {
  echo "driftread: SUPABASE_ANON_KEY looks like a server key ($1); refusing to publish it in env.js." >&2
  echo "driftread: use the anon or publishable key here; the service_role / secret key belongs to the backend only." >&2
  exit 1
}

case "$key" in
  sb_secret_*) refuse "sb_secret_ key" ;;
  *.*.*)
    payload=$(printf '%s' "$key" | cut -d. -f2 | tr '_-' '/+')
    case $(( ${#payload} % 4 )) in
      2) payload="${payload}==" ;;
      3) payload="${payload}=" ;;
    esac
    role=$(printf '%s' "$payload" | base64 -d 2>/dev/null | tr -d ' \t\r\n' \
      | sed -n 's/.*"role":"\([^"]*\)".*/\1/p' || true)
    if [ "$role" = "service_role" ]; then
      refuse "JWT role service_role"
    fi
    ;;
esac

envsubst '${SUPABASE_URL} ${SUPABASE_ANON_KEY}' \
  < "$template" \
  > "$tmp"
mv "$tmp" "$out"
