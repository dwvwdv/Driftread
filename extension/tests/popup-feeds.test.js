const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const Offline = require('../offline.js');

function element(tag = 'div') {
  return { tag, children: [], style: {}, attributes: {}, textContent: '', className: '', disabled: false, title: '',
    handlers: {},
    addEventListener(event, handler) { this.handlers[event] = handler; },
    setAttribute(name, value) { this.attributes[name] = String(value); },
    replaceChildren(...children) { this.children = children; },
    append(...children) { this.children.push(...children); },
    appendChild(child) { this.children.push(child); } };
}
const settle = async () => { for (let i = 0; i < 50; i++) await Promise.resolve(); };
const walk = (node, out = []) => { out.push(node); for (const child of node.children || []) walk(child, out); return out; };

function feedsHarness(feeds, importFeed, { tabUrl = 'https://site.test/', discover = async () => ({ candidates: [] }) } = {}) {
  const elements = Object.fromEntries(['list', 'reading', 'status', 'sync', 'config-hint', 'open-options']
    .map(id => [id, element()]));
  const imports = [];
  const probes = [];
  const context = vm.createContext({
    DriftreadOffline: Offline,
    document: { getElementById: id => elements[id], createElement: element, querySelectorAll: () => [] },
    connection: async () => ({ apiUrl: 'https://example.test/api', accessToken: 'token-a', account: null }),
    personalRequest: async (path, options) => {
      if (path === '/discover') { probes.push(JSON.parse(options.body).url); return discover(); }
      imports.push(JSON.parse(options.body).feed_url); return importFeed();
    },
    storageMutation: async () => null,
    chrome: {
      tabs: { query: async () => [{ id: 1, url: tabUrl }], sendMessage: (id, message, callback) => callback({ feeds }) },
      scripting: { executeScript: async () => [] }, runtime: { openOptionsPage() {} },
      storage: { local: { get: async () => ({}) }, onChanged: { addListener() {} } },
    },
  });
  vm.runInContext(fs.readFileSync(require.resolve('../popup.js'), 'utf8'), context);
  const buttons = () => walk(elements.list).filter(node => node.tag === 'button');
  return { elements, imports, probes, buttons };
}

test('detected feeds render as text, each add button names its feed', async () => {
  const h = feedsHarness([{ title: '<img src=x onerror=alert(1)>', href: 'https://a.test/feed' }, { href: 'https://b.test/rss' }],
    async () => ({}));
  await settle();
  const texts = walk(h.elements.list).map(node => node.textContent);
  assert.ok(texts.includes('<img src=x onerror=alert(1)>'));
  assert.deepEqual(h.buttons().map(b => b.attributes['aria-label']),
    ['把「<img src=x onerror=alert(1)>」加入 Driftread', '把「(無標題)」加入 Driftread']);
  assert.equal(h.buttons()[0].disabled, false);
});

test('a failed add can be pressed again, a successful one stays done', async () => {
  let fail = true;
  const h = feedsHarness([{ title: 'A', href: 'https://a.test/feed' }], async () => {
    if (fail) throw new Error('401 token expired');
    return {};
  });
  await settle();
  const [button] = h.buttons();
  await button.handlers.click();
  assert.equal(button.textContent, '失敗，重試');
  assert.equal(button.disabled, false);
  assert.equal(button.title, '401 token expired');

  fail = false;
  await button.handlers.click();
  assert.equal(button.textContent, '已加入 ✓');
  assert.equal(button.disabled, true);
  assert.deepEqual(h.imports, ['https://a.test/feed', 'https://a.test/feed']);
});

test('a page with no declared feed can be probed by the server on request', async () => {
  const h = feedsHarness([], async () => ({}), {
    discover: async () => ({ candidates: [{ title: 'Blog', feed_url: 'https://site.test/feed', sample_titles: ['<b>Latest</b>'] }] }),
  });
  await settle();
  assert.deepEqual(h.probes, [], 'nothing is sent before the click');
  const [probe] = h.buttons();
  assert.equal(probe.textContent, '請 Driftread 找找看');
  await probe.handlers.click();
  assert.deepEqual(h.probes, ['https://site.test/']);
  const texts = walk(h.elements.list).map(node => node.textContent);
  assert.ok(texts.includes('<b>Latest</b>'), 'sample titles render as text');
  assert.deepEqual(h.buttons().map(b => b.attributes['aria-label']), ['把「Blog」加入 Driftread']);
  await h.buttons()[0].handlers.click();
  assert.deepEqual(h.imports, ['https://site.test/feed']);
});

test('a probe that finds nothing or fails says so, and a failure can be retried', async () => {
  let fail = true;
  const h = feedsHarness([], async () => ({}), {
    discover: async () => { if (fail) throw new Error('無法連線到 Driftread'); return { candidates: [] }; },
  });
  await settle();
  const [probe] = h.buttons();
  await probe.handlers.click();
  assert.equal(probe.textContent, '探測失敗，重試');
  assert.equal(probe.disabled, false);
  fail = false;
  await probe.handlers.click();
  assert.equal(probe.textContent, 'Driftread 也沒找到 feed');
});

test('no probe is offered for pages that are not web pages', async () => {
  const h = feedsHarness([], async () => ({}), { tabUrl: 'chrome://extensions/' });
  await settle();
  assert.deepEqual(h.buttons(), []);
});
