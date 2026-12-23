const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const Offline = require('../offline.js');
const { installBackground } = require('./helpers/background');

const ENV_JS = "window.__env = {\n  supabaseUrl: 'https://auth.example.test',\n  supabaseAnonKey: 'anon-key',\n};\n";
const session = (token, extra = {}) => ({ access_token: token, refresh_token: `refresh-${token}`,
  expires_at: Math.floor(Date.now() / 1000) + 3600, ...extra });

// Route fetches by URL; every call is recorded.
function router(routes) {
  const calls = [];
  const fetch = async (url, options = {}) => {
    calls.push({ url: String(url), options });
    for (const [pattern, handler] of routes) {
      if (String(url).includes(pattern)) {
        const { status = 200, body = {}, text } = await handler(String(url), options);
        return { status, ok: status < 400, json: async () => body, text: async () => text ?? JSON.stringify(body) };
      }
    }
    throw new Error(`unexpected fetch ${url}`);
  };
  return { fetch, calls };
}

function client(fetchImpl, initialSession = {}) {
  const stored = { ...initialSession };
  const messages = [];
  const context = vm.createContext({
    fetch: fetchImpl, URL, DriftreadOffline: Offline, atob,
    chrome: {
      storage: { session: { get: async () => ({ ...stored }) } },
      runtime: { sendMessage: async message => {
        messages.push(message);
        if (message.action === 'refresh') {
          if (message.connectionId !== stored.connectionId) return { ok: true, value: false };
          Object.assign(stored, { accessToken: message.accessToken, refreshToken: message.refreshToken, expiresAt: message.expiresAt });
        }
        if (message.action === 'clear') for (const key of Object.keys(stored)) delete stored[key];
        return { ok: true, value: true };
      } },
    },
  });
  vm.runInContext(fs.readFileSync(require.resolve('../offline-client.js'), 'utf8'), context);
  return { context, stored, messages, run: code => vm.runInContext(code, context) };
}

const signInWith = (c, args) => c.run(`signIn(${JSON.stringify({ apiUrl: 'https://site.example.test/api', ...args })})`);

test('signing in reads the site env.js and keeps a renewable session', async () => {
  const r = router([
    ['/env.js', () => ({ text: ENV_JS })],
    ['/auth/v1/token?grant_type=password', () => ({ body: session('a1', { user: { factors: [] } }) })],
  ]);
  const c = client(r.fetch);
  const fields = await signInWith(c, { email: 'me@example.test', password: 'pw' });
  assert.equal(r.calls[0].url, 'https://site.example.test/env.js');
  assert.equal(r.calls[1].url, 'https://auth.example.test/auth/v1/token?grant_type=password');
  assert.equal(r.calls[1].options.headers.apikey, 'anon-key');
  assert.deepEqual(JSON.parse(r.calls[1].options.body), { email: 'me@example.test', password: 'pw' });
  assert.equal(fields.accessToken, 'a1');
  assert.equal(fields.refreshToken, 'refresh-a1');
  assert.ok(fields.expiresAt > Date.now());
  assert.equal(fields.authUrl, 'https://auth.example.test');
});

test('an account with two-step verification needs the code, then verifies it', async () => {
  const factor = { id: 'f1', factor_type: 'totp', status: 'verified' };
  const r = router([
    ['/env.js', () => ({ text: ENV_JS })],
    ['/token?grant_type=password', () => ({ body: session('aal1', { user: { factors: [factor] } }) })],
    ['/factors/f1/challenge', () => ({ body: { id: 'ch1' } })],
    ['/factors/f1/verify', (_, options) => JSON.parse(options.body).code === '123456'
      ? { body: session('aal2') } : { status: 422, body: { msg: 'invalid' } }],
  ]);
  const c = client(r.fetch);
  await assert.rejects(signInWith(c, { email: 'me@example.test', password: 'pw' }), { message: /請填入驗證器上的 6 位數代碼/ });
  await assert.rejects(signInWith(c, { email: 'me@example.test', password: 'pw', code: '000000' }), { message: '驗證碼不正確或已過期' });
  const fields = await signInWith(c, { email: 'me@example.test', password: 'pw', code: '123 456' });
  assert.equal(fields.accessToken, 'aal2');
  const verify = r.calls.findLast(call => call.url.includes('/verify'));
  assert.equal(verify.options.headers.Authorization, 'Bearer aal1');
  assert.deepEqual(JSON.parse(verify.options.body), { challenge_id: 'ch1', code: '123456' });
});

test('a wrong password and an unusable env.js are explained', async () => {
  const wrong = client(router([
    ['/env.js', () => ({ text: ENV_JS })],
    ['/token', () => ({ status: 400, body: { error: 'invalid_grant' } })],
  ]).fetch);
  await assert.rejects(signInWith(wrong, { email: 'me@example.test', password: 'x' }), { message: 'Email 或密碼不正確' });
  const serverKey = client(router([['/env.js', () => ({ text: ENV_JS.replace('anon-key', 'sb_secret_abc') })]]).fetch);
  await assert.rejects(signInWith(serverKey, { email: 'me@example.test', password: 'x' }), { message: /登入設定不完整/ });
  const missing = client(router([['/env.js', () => ({ status: 404, text: '' })]]).fetch);
  await assert.rejects(signInWith(missing, { email: 'me@example.test', password: 'x' }), { message: /讀不到這個 Driftread 網站的登入設定/ });
});

const signedIn = (extra = {}) => ({ apiUrl: 'https://site.example.test/api', accessToken: 'old', refreshToken: 'refresh-old',
  expiresAt: Date.now() + 3_600_000, authUrl: 'https://auth.example.test', anonKey: 'anon-key',
  account: 'a', connectionId: 'c1', ...extra });

test('an expiring token is renewed before the request and stored for the same connection', async () => {
  const r = router([
    ['/token?grant_type=refresh_token', (_, options) => ({ body: session(JSON.parse(options.body).refresh_token === 'refresh-old' ? 'new' : 'bad') })],
    ['/api/me/sync', (_, options) => ({ body: { token: options.headers.Authorization } })],
  ]);
  const c = client(r.fetch, signedIn({ expiresAt: Date.now() + 10_000 }));
  const result = await c.run(`personalRequest('/me/sync')`);
  assert.equal(result.token, 'Bearer new');
  assert.equal(c.stored.accessToken, 'new');
  assert.equal(c.stored.refreshToken, 'refresh-new');
  assert.equal(c.messages.find(m => m.action === 'refresh').connectionId, 'c1');
});

test('a 401 renews once and retries; a revoked session clears the connection', async () => {
  let apiCalls = 0;
  const ok = router([
    ['/token?grant_type=refresh_token', () => ({ body: session('new') })],
    ['/api/me/sync', (_, options) => (++apiCalls, options.headers.Authorization === 'Bearer new'
      ? { body: { fine: true } } : { status: 401, body: { detail: 'expired' } })],
  ]);
  const c = client(ok.fetch, signedIn());
  assert.deepEqual({ ...(await c.run(`personalRequest('/me/sync')`)) }, { fine: true });
  assert.equal(apiCalls, 2);

  const revoked = router([
    ['/token?grant_type=refresh_token', () => ({ status: 400, body: { error: 'invalid_grant' } })],
    ['/api/me/sync', () => ({ status: 401, body: { detail: 'expired' } })],
  ]);
  const gone = client(revoked.fetch, signedIn());
  await assert.rejects(gone.run(`personalRequest('/me/sync')`), { message: '登入已失效，請重新連線' });
  assert.equal(gone.stored.accessToken, undefined);
});

test('the service worker stores a renewal only for the connection that asked', async () => {
  const sessionStore = { apiUrl: 'https://site.example.test/api', accessToken: 'old', refreshToken: 'r-old',
    account: 'a', connectionId: 'c2' };
  const chrome = { storage: {
    session: { get: async () => ({ ...sessionStore }), set: async v => Object.assign(sessionStore, v), clear: async () => {} },
    local: { get: async () => ({}), set: async () => {}, remove: async () => {} },
  }, runtime: {} };
  installBackground(chrome);
  const stale = await chrome.runtime.sendMessage({ type: 'driftread:storage', action: 'refresh',
    connectionId: 'c1', accessToken: 'x', refreshToken: 'y', expiresAt: 1 });
  assert.deepEqual(stale, { ok: true, value: false });
  assert.equal(sessionStore.accessToken, 'old');
  const fresh = await chrome.runtime.sendMessage({ type: 'driftread:storage', action: 'refresh',
    connectionId: 'c2', accessToken: 'new', refreshToken: 'r-new', expiresAt: 5 });
  assert.deepEqual(fresh, { ok: true, value: true });
  assert.equal(sessionStore.accessToken, 'new');
  assert.equal(sessionStore.refreshToken, 'r-new');
});
