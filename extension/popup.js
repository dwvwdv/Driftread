async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function loadConfig() {
  const cfg = await connection();
  return { apiUrl: cfg.apiUrl || '', apiKey: cfg.accessToken || '' };
}
async function importFeed(feedUrl) {
  return personalRequest('/discover/import', { method: 'POST', body: JSON.stringify({ feed_url: feedUrl }) });
}

// The page declares no feed: ask the user's own Driftread server to probe it
// (common paths such as /feed and /rss.xml). Only on a click, since it sends
// the page's address to that server.
async function discoverFeeds(pageUrl) {
  const result = await personalRequest('/discover', { method: 'POST', body: JSON.stringify({ url: pageUrl }) });
  return (result?.candidates || []).map((c) => ({ title: c.title, href: c.feed_url, samples: c.sample_titles || [] }));
}

function render(feeds, cfgOk, pageUrl = null) {
  const list = document.getElementById('list');
  list.replaceChildren();
  if (!feeds.length) {
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = '此頁面沒有偵測到 feed。';
    list.appendChild(empty);
    if (cfgOk && /^https?:\/\//.test(pageUrl || '')) {
      const probe = document.createElement('button');
      probe.className = 'secondary';
      probe.textContent = '請 Driftread 找找看';
      probe.setAttribute('aria-label', '請 Driftread 伺服器探測這個網頁有沒有 feed');
      probe.addEventListener('click', async () => {
        probe.disabled = true;
        probe.textContent = '探測中...';
        try {
          const found = await discoverFeeds(pageUrl);
          if (found.length) {
            render(found, cfgOk);
          } else {
            probe.textContent = 'Driftread 也沒找到 feed';
          }
        } catch (e) {
          probe.textContent = '探測失敗，重試';
          probe.title = String(e?.message || e);
          probe.disabled = false;
        }
      });
      list.appendChild(probe);
    }
    return;
  }
  // Built with createElement rather than innerHTML: titles and URLs come from
  // the page being browsed, so they only ever go in as text.
  feeds.forEach((f) => {
    const title = f.title || '(無標題)';
    const div = document.createElement('div');
    div.className = 'feed';
    const titleEl = document.createElement('div');
    titleEl.className = 'feed-title';
    titleEl.textContent = title;
    const urlEl = document.createElement('div');
    urlEl.className = 'feed-url';
    urlEl.textContent = f.href;
    // Newest titles from a server probe, so similar feeds can be told apart.
    const samples = document.createElement('ul');
    samples.className = 'feed-samples';
    for (const sample of f.samples || []) {
      const li = document.createElement('li');
      li.textContent = sample;
      samples.appendChild(li);
    }
    const actions = document.createElement('div');
    actions.style.marginTop = '6px';
    const btn = document.createElement('button');
    btn.className = 'add';
    btn.textContent = '加入 Driftread';
    // Every detected feed has the same button text; name the feed for screen readers.
    btn.setAttribute('aria-label', `把「${title}」加入 Driftread`);
    btn.disabled = !cfgOk;
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      btn.textContent = '匯入中...';
      try {
        await importFeed(f.href);
        btn.textContent = '已加入 ✓';
      } catch (e) {
        // Leave it pressable: a network blip or an expired token should not
        // need the popup reopened to try again.
        btn.textContent = '失敗，重試';
        btn.title = String(e?.message || e);
        btn.disabled = false;
      }
    });
    actions.appendChild(btn);
    div.append(titleEl, urlEl);
    if (samples.children.length) div.appendChild(samples);
    div.appendChild(actions);
    list.appendChild(div);
  });
}

(async () => {
  const cfg = await loadConfig();
  const cfgOk = cfg.apiUrl && cfg.apiKey;
  document.getElementById('config-hint').style.display = cfgOk ? 'none' : 'block';
  document.getElementById('open-options').addEventListener('click', (e) => {
    e.preventDefault();
    chrome.runtime.openOptionsPage();
  });
  const tab = await getActiveTab();
  try {
    const results = await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
    chrome.tabs.sendMessage(tab.id, { type: 'driftread:detect' }, resp => render(resp?.feeds || [], cfgOk, tab.url));
  } catch { render([], cfgOk, tab?.url); }
})();

async function renderReading(state) {
  const target = document.getElementById('reading'); target.replaceChildren();
  const cfg = await connection();
  const accountEl = document.getElementById('account');
  if (accountEl) accountEl.textContent = cfg.account ? (cfg.accountLabel || '') : '';
  if (!DriftreadOffline.usable(state, cfg.account)) {
    if (state && cfg.account && state.account !== cfg.account) await storageMutation('prune', { connectionId: cfg.connectionId });
    document.getElementById('status').textContent = '請連線並同步閱讀（離線保存最多 24 小時）'; return;
  }
  for (const article of state.items) {
    const card = document.createElement('div'); card.className = 'feed';
    const title = document.createElement('a'); title.textContent = article.title;
    if (/^https?:\/\//.test(article.url)) { title.href = article.url; title.target = '_blank'; title.rel = 'noopener'; }
    const summary = document.createElement('p'); summary.textContent = article.summary || '';
    card.append(title, summary);
    for (const [kind, label] of [['read','已讀'],['favorite','收藏'],['read_later','稍後讀']]) {
      const button = document.createElement('button');
      const pending = state.pending.find(p => p.articleId === article.id && p.kind === kind);
      const enabled = pending ? pending.enabled : kind === 'read' ? article.is_read : article.bookmark_types.includes(kind);
      button.textContent = (enabled ? '取消' : '標記') + label;
      button.disabled = syncing;
      button.onclick = async () => {
        try {
          state = await storageMutation('queue', { connectionId: cfg.connectionId, articleId: article.id, kind, enabled: !enabled });
        } catch (error) { document.getElementById('status').textContent = error.message; return; }
        await renderReading(state);
        document.getElementById('status').textContent = '變更已保存，連線後按同步送出';
      };
      card.appendChild(button);
    }
    target.appendChild(card);
  }
}
let syncing = false;
document.getElementById('sync').onclick = async () => {
  syncing = true;
  for (const button of document.querySelectorAll('#reading button')) button.disabled = true;
  const button = document.getElementById('sync'); button.disabled = true;
  try { await renderReading(await syncReading()); document.getElementById('status').textContent = '已同步最近 100 篇'; }
  catch (error) { document.getElementById('status').textContent = error.message; }
  finally { syncing = false; button.disabled = false; await renderReading((await chrome.storage.local.get('readingCache')).readingCache); }
};
chrome.storage.local.get('readingCache').then(result => renderReading(result.readingCache));
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'session' && (changes.account || changes.connectionId)) {
    document.getElementById('reading').replaceChildren();
    chrome.storage.local.get('readingCache').then(result => renderReading(result.readingCache));
  }
});
