// Rendered into /usr/share/nginx/html/env.js by
// docker-entrypoint.d/15-render-driftread-env.sh (envsubst) when the
// container starts; never goes through `ng build`. The shape matches
// public/env.js. Keep this comment free of placeholders and non-ASCII:
// envsubst replaces placeholders in comments too, and nginx serves the
// file without a charset.
window.__env = {
  supabaseUrl: '${SUPABASE_URL}',
  supabaseAnonKey: '${SUPABASE_ANON_KEY}',
};
