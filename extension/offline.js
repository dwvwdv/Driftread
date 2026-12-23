// Pure cache/queue operations shared by the popup and Node regression tests.
const DriftreadOffline = {
  empty(account) { return { account, items: [], pending: [], cursor: null, updatedAt: 0 }; },
  queue(state, articleId, kind, enabled) {
    if (!['read', 'favorite', 'read_later'].includes(kind) ||
        !state.items.some(a => a.id === articleId)) throw new Error('這篇文章不在離線快取中');
    const articleIds = new Set(state.pending.map(p => p.articleId));
    if (!articleIds.has(articleId) && articleIds.size >= 100) throw new Error('待同步文章已達 100 篇，請先同步');
    const pending = state.pending.filter(p => !(p.articleId === articleId && p.kind === kind));
    pending.push({ articleId, kind, enabled: Boolean(enabled) });
    return { ...state, pending };
  },
  apply(state, response, now = Date.now()) {
    if (response.account_id !== state.account) throw new Error('Account changed');
    const items = response.changed ? response.items.map(({ content, search_vector, ...item }) => item) : state.items;
    return { ...state, items, cursor: response.cursor, updatedAt: now };
  },
  usable(state, account, now = Date.now()) {
    return Boolean(state && account) && state.account === account && now - state.updatedAt < 24 * 60 * 60 * 1000;
  },
  // A Supabase server key pasted where the account token goes (docs/SECURITY.md
  // #39). Caught before it is stored or sent anywhere: 'secret' for sb_secret_
  // keys, 'service_role' for a legacy JWT with that role, else null. The JWT
  // payload is only decoded, never trusted for anything else.
  serverKeyKind(token) {
    const value = String(token || '').trim();
    if (value.startsWith('sb_secret_')) return 'secret';
    const parts = value.split('.');
    if (parts.length !== 3) return null;
    try {
      const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(parts[1].length / 4) * 4, '=');
      const text = typeof atob === 'function' ? atob(b64) : Buffer.from(b64, 'base64').toString('binary');
      return JSON.parse(text)?.role === 'service_role' ? 'service_role' : null;
    } catch {
      return null;
    }
  },
  // The account's email from a Supabase access token, only to show which
  // account is connected. Decoded, never verified: the API checks the token.
  tokenEmail(token) {
    const parts = String(token || '').split('.');
    if (parts.length !== 3) return '';
    try {
      const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(parts[1].length / 4) * 4, '=');
      const binary = typeof atob === 'function' ? atob(b64) : Buffer.from(b64, 'base64').toString('binary');
      const text = decodeURIComponent(Array.from(binary, c => '%' + c.charCodeAt(0).toString(16).padStart(2, '0')).join(''));
      const email = JSON.parse(text)?.email;
      return typeof email === 'string' && email.length <= 254 ? email : '';
    } catch {
      return '';
    }
  },
};
if (typeof module !== 'undefined') module.exports = DriftreadOffline;
