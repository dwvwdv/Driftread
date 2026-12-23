// The API's answer for a password-only token of an account with two-step verification.
const MFA_REQUIRED_DETAIL = '這個帳號已開啟兩步驟驗證，請先完成驗證';
// Tokens stay in extension session storage, never sync across Chrome accounts.
const AUTH_KEYS = ['refreshToken', 'expiresAt', 'authUrl', 'anonKey', 'accountLabel'];
async function connection() {
  return chrome.storage.session.get(['apiUrl', 'accessToken', 'account', 'connectionId', ...AUTH_KEYS]);
}
async function storageMutation(action, data = {}) {
  const result = await chrome.runtime.sendMessage({ type: 'driftread:storage', action, ...data });
  if (!result?.ok) throw new Error(result?.error || '離線資料儲存失敗，請重試');
  return result.value;
}
async function clearConnection(expected = null, intent = null) {
  return storageMutation('clear', { expected: Boolean(expected), connectionId: expected?.connectionId, intent });
}
async function personalRequest(path, options = {}, expected = null, { candidate = false } = {}) {
  let cfg = expected || await connection();
  // Candidate credentials are checked without replacing or clearing the active account.
  if (expected && !candidate) {
    const current = await connection();
    if (current.connectionId !== expected.connectionId) throw new Error('帳號已切換');
    // Same connection: use its newest tokens, which an earlier request in this
    // sync may have renewed (a used refresh token must not be sent again).
    cfg = current;
  }
  if (!cfg.accessToken) throw new Error('請先連線帳號');
  // A signed-in connection renews its own short-lived token a minute early.
  // A candidate is a sign-in made moments ago and is never renewed: its stored
  // tokens must stay the ones options.js commits.
  if (!candidate && cfg.refreshToken && cfg.expiresAt && Date.now() > cfg.expiresAt - 60_000) {
    cfg = await renewConnection(cfg);
  }
  const send = async () => {
    try {
      return await fetch(cfg.apiUrl.replace(/\/$/, '') + path, {
        ...options, headers: { 'Content-Type': 'application/json',
          Authorization: `Bearer ${cfg.accessToken}`, ...(options.headers || {}) },
      });
    } catch {
      // fetch's own TypeError ("Failed to fetch") says nothing a reader can act on.
      throw new Error('無法連線到 Driftread，請確認網路與 API 網址');
    }
  };
  let response = await send();
  if (response.status === 401 && cfg.refreshToken && !candidate) {
    // The token may have been revoked or expired early; one renewal, one retry.
    cfg = await renewConnection(cfg);
    response = await send();
  }
  if (response.status === 401 || response.status === 403) {
    // Read before clearing: the API says when the token is fine but the account
    // has two-step verification on and this token came from before the code.
    const reason = await readableDetail(response);
    // Only erase the failing account; a new account may have connected in flight.
    if (!candidate) await clearConnection(cfg);
    if (reason === MFA_REQUIRED_DETAIL) {
      throw new Error('這個帳號已開啟兩步驟驗證：請在設定頁用 Email、密碼與驗證碼連線，或在 Driftread 輸入驗證碼後再複製一次 Access Token');
    }
    throw new Error('登入已失效，請重新連線');
  }
  if (!response.ok) {
    const reason = await readableDetail(response);
    const error = new Error(reason ? `請求失敗 (${response.status})：${reason}` : `請求失敗 (${response.status})`);
    error.status = response.status; throw error;
  }
  return response.status === 204 ? null : response.json();
}
// ── Signing in with the account itself ─────────────────────────────────────
// The extension keeps its own Supabase session (separate from the website's),
// so it can renew the hourly access token instead of asking for a new one.
// The Supabase address and public anon key come from the site's env.js, the
// same values every visitor's browser already gets.
function authError(message, status) { const error = new Error(message); error.status = status; return error; }
async function loadAuthConfig(apiUrl) {
  let text;
  try {
    const response = await fetch(new URL(apiUrl).origin + '/env.js', { cache: 'no-store' });
    if (!response.ok) throw new Error();
    text = await response.text();
  } catch { throw new Error('讀不到這個 Driftread 網站的登入設定，請確認 API 網址，或改用 Access Token'); }
  const pick = name => text.match(new RegExp(`${name}\\s*:\\s*['"]([^'"]*)['"]`))?.[1] || '';
  const authUrl = pick('supabaseUrl').replace(/\/$/, '');
  const anonKey = pick('supabaseAnonKey');
  let url;
  try { url = new URL(authUrl); } catch { url = null; }
  if (!url || !anonKey || DriftreadOffline.serverKeyKind(anonKey) ||
      !(url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname)))) {
    throw new Error('這個 Driftread 網站的登入設定不完整，請改用 Access Token');
  }
  return { authUrl, anonKey };
}
async function authRequest(config, path, body, accessToken) {
  let response;
  try {
    response = await fetch(config.authUrl + '/auth/v1' + path, { method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: config.anonKey,
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) },
      body: JSON.stringify(body) });
  } catch { throw authError('無法連線到登入服務，請確認網路', 0); }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw authError('', response.status);
  return data;
}
function sessionFields(config, data) {
  if (typeof data?.access_token !== 'string' || typeof data?.refresh_token !== 'string') {
    throw new Error('登入服務的回應格式不正確');
  }
  const expiresAt = Number.isFinite(data.expires_at) ? data.expires_at * 1000
    : Date.now() + (Number(data.expires_in) || 3600) * 1000;
  return { accessToken: data.access_token, refreshToken: data.refresh_token, expiresAt,
    authUrl: config.authUrl, anonKey: config.anonKey };
}
async function signIn({ apiUrl, email, password, code }) {
  const config = await loadAuthConfig(apiUrl);
  let data;
  try { data = await authRequest(config, '/token?grant_type=password', { email, password }); }
  catch (error) {
    if (error.status === 400 || error.status === 401) throw new Error('Email 或密碼不正確');
    if (error.status === 429) throw new Error('登入嘗試太多次，請稍後再試');
    throw error.message ? error : new Error(`登入失敗 (${error.status})`);
  }
  const factor = (data?.user?.factors || []).find(f => f?.factor_type === 'totp' && f?.status === 'verified');
  if (!factor) return sessionFields(config, data);
  const digits = String(code || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(digits)) throw new Error('這個帳號已開啟兩步驟驗證，請填入驗證器上的 6 位數代碼再連線');
  try {
    const challenge = await authRequest(config, `/factors/${encodeURIComponent(factor.id)}/challenge`, {}, data.access_token);
    const verified = await authRequest(config, `/factors/${encodeURIComponent(factor.id)}/verify`,
      { challenge_id: challenge.id, code: digits }, data.access_token);
    return sessionFields(config, verified);
  } catch (error) {
    if (error.status === 400 || error.status === 422) throw new Error('驗證碼不正確或已過期');
    throw error.message ? error : new Error(`驗證失敗 (${error.status})`);
  }
}
async function renewConnection(cfg) {
  let fields;
  try {
    fields = sessionFields(cfg, await authRequest(cfg, '/token?grant_type=refresh_token',
      { refresh_token: cfg.refreshToken }));
  } catch (error) {
    if (error.status === 0) throw error;
    // The session was signed out or revoked: the same as an expired token.
    await clearConnection(cfg);
    throw new Error('登入已失效，請重新連線');
  }
  const stored = await storageMutation('refresh', { connectionId: cfg.connectionId, ...fields });
  if (!stored) throw new Error('帳號已切換');
  return { ...cfg, ...fields };
}
async function signOut(cfg) {
  // Best effort: ends the extension's own Supabase session, never the website's.
  // scope=local matters: Supabase's default (global) signs out every session
  // of the account, the website included.
  if (!cfg?.refreshToken || !cfg.accessToken || !cfg.authUrl) return;
  try { await authRequest(cfg, '/logout?scope=local', {}, cfg.accessToken); } catch { /* already gone */ }
}
// The API's own short `detail` (e.g. why a feed can't be imported); a proxy's
// HTML page or a validation array is left out.
async function readableDetail(response) {
  try {
    const body = await response.json();
    return typeof body?.detail === 'string' && body.detail.length <= 200 ? body.detail : '';
  } catch { return ''; }
}
async function syncReading() {
  const cfg = await connection();
  if (!cfg.account) throw new Error('請先連線帳號');
  let state = (await chrome.storage.local.get('readingCache')).readingCache;
  if (state?.account !== cfg.account) state = DriftreadOffline.empty(cfg.account);
  async function pull() {
    const params = new URLSearchParams();
    if (state.cursor) params.set('cursor', state.cursor);
    for (const id of new Set(state.pending.map(p => p.articleId))) params.append('pending_ids', id);
    const response = await personalRequest('/me/sync?' + params, {}, cfg);
    state = await storageMutation('pull', { connectionId: cfg.connectionId, response });
  }
  // Apply rights/deletion invalidations before replay, including pending articles
  // that aged out of the bounded recent cache but remain authorized.
  await pull();
  const hadPending = state.pending.length > 0;
  for (const operation of [...state.pending]) {
    const { articleId, kind, enabled } = operation;
    try {
      await personalRequest('/me/sync/operations', { method: 'POST',
        body: JSON.stringify({ article_id: articleId, kind, enabled }) }, cfg);
    } catch (error) { if (![404,409].includes(error.status)) throw error; }
    state = await storageMutation('acknowledge', { connectionId: cfg.connectionId, operation });
  }
  if (hadPending) await pull();
  return state;
}
