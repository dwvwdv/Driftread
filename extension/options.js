const apiUrlEl = document.getElementById('apiUrl');
const tokenEl = document.getElementById('accessToken');
// Optional: older test harnesses and pages render only the token field.
const emailEl = document.getElementById('email');
const passwordEl = document.getElementById('password');
const codeEl = document.getElementById('code');
const currentEl = document.getElementById('current');
function showCurrent(cfg) {
  if (!currentEl) return;
  const label = cfg?.account ? (cfg.accountLabel || '已連線的帳號') : '';
  currentEl.textContent = label ? `目前連線：${label}` : '目前沒有連線帳號';
}
function clearSecrets() {
  tokenEl.value = '';
  if (passwordEl) passwordEl.value = '';
  if (codeEl) codeEl.value = '';
}
const savedEl = document.getElementById('saved');
let connectionGeneration = 0;
let connectionMutations = Promise.resolve();
function mutateConnection(generation, action) {
  const task = connectionMutations.then(() => generation === connectionGeneration ? action() : false);
  connectionMutations = task.catch(() => {});
  return task;
}
function showFeedback(message) {
  savedEl.textContent = message;
  savedEl.hidden = false;
}
chrome.storage.session.get(['apiUrl', 'account', 'accountLabel'], cfg => {
  apiUrlEl.value = cfg.apiUrl || '';
  showCurrent(cfg);
});
// Erase legacy admin credentials, which personal reading never needs.
chrome.storage.sync.remove(['apiKey', 'apiUrl']);
document.getElementById('disconnect').addEventListener('click', async () => {
  const generation = ++connectionGeneration;
  const intent = crypto.randomUUID();
  try {
    await storageMutation('intent', { intent });
    const previous = await connection();
    const cleared = await mutateConnection(generation, () => clearConnection(null, intent));
    if (cleared) await signOut(previous);
  } catch (error) { if (generation === connectionGeneration) showFeedback(error.message); return; }
  if (generation !== connectionGeneration) return;
  clearSecrets(); showCurrent(null); showFeedback('已中斷連線並清除離線資料');
});
document.getElementById('save').addEventListener('click', async () => {
  const generation = ++connectionGeneration;
  const accessToken = tokenEl.value.trim();
  const email = emailEl?.value.trim() || '';
  const password = passwordEl?.value || '';
  if (email && !password) { showFeedback('請輸入密碼'); return; }
  if (!email && DriftreadOffline.serverKeyKind(accessToken)) {
    // Never store or send it: this is a key that bypasses every account's RLS.
    tokenEl.value = '';
    showFeedback('這是 Supabase 的伺服器金鑰（service_role／secret），不能貼在這裡；請貼上登入帳號的 Access Token');
    return;
  }
  const intent = crypto.randomUUID();
  const begun = storageMutation('intent', { intent });
  begun.catch(() => {}); // Permission validation may reject before this message finishes.
  // A sign-in that does not become the connection is signed out again.
  let auth = null;
  let kept = false;
  try {
    const apiUrl = apiUrlEl.value.trim().replace(/\/$/, '');
    const url = new URL(apiUrl);
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost','127.0.0.1'].includes(url.hostname))) {
      throw new Error('API 必須使用 HTTPS（本機開發除外）');
    }
    const [granted] = await Promise.all([chrome.permissions.request({ origins: [url.origin + '/*'] }), begun]);
    if (generation !== connectionGeneration) return;
    if (!granted) throw new Error('需要 API 網域權限才能連線');
    await connectionMutations;
    if (generation !== connectionGeneration) return;
    const previous = await connection();
    const connectionId = crypto.randomUUID();
    // Every auth key is written, so a token connection never keeps a previous
    // sign-in's refresh token.
    auth = email ? await signIn({ apiUrl, email, password, code: codeEl?.value })
      : { accessToken, refreshToken: '', expiresAt: 0, authUrl: '', anonKey: '' };
    if (generation !== connectionGeneration) return;
    // Shown in the options page and popup so it is clear which account syncs.
    const cfg = { apiUrl, connectionId, ...auth, accountLabel: email || DriftreadOffline.tokenEmail(auth.accessToken) };
    const response = await personalRequest('/me/sync', {}, cfg, { candidate: true });
    if (generation !== connectionGeneration || (await connection()).connectionId !== previous.connectionId) return;
    if (!response || typeof response.account_id !== 'string' || !response.account_id ||
        response.changed !== true || typeof response.cursor !== 'string' || !Array.isArray(response.items)) {
      throw new Error('初始同步回應格式不正確，原連線已保留');
    }
    const committed = await mutateConnection(generation, () => storageMutation('connect', {
      intent, connectionId: previous.connectionId, candidate: cfg, response,
    }));
    if (!committed) return;
    kept = true;
    // The replaced sign-in's session is no longer used by anything.
    if (previous.refreshToken && previous.refreshToken !== auth.refreshToken) await signOut(previous);
    if (generation !== connectionGeneration) return;
    clearSecrets(); showCurrent({ account: response.account_id, accountLabel: cfg.accountLabel }); showFeedback('帳號已連線');
  } catch (error) { if (generation === connectionGeneration) showFeedback(error.message); }
  finally { if (auth && !kept) await signOut(auth); }
});
