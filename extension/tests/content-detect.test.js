const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function link(attrs) {
  return { getAttribute: name => attrs[name] ?? null };
}

function run(links, context = null) {
  const listeners = [];
  const sent = [];
  const ctx = context || vm.createContext({
    URL,
    location: { href: 'https://blog.test/post' },
    document: { title: 'Blog', baseURI: 'https://blog.test/post', querySelectorAll: () => links },
    chrome: { runtime: {
      onMessage: { addListener: fn => listeners.push(fn) },
      sendMessage: msg => sent.push(msg),
    } },
  });
  vm.runInContext(fs.readFileSync(require.resolve('../content.js'), 'utf8'), ctx);
  return { ctx, listeners, sent };
}

function detect(listener) {
  let response;
  listener({ type: 'driftread:detect' }, null, value => { response = value; });
  return response;
}

test('keeps the other feeds when one href is malformed, drops duplicates and non-http links', () => {
  const { listeners, sent } = run([
    link({ type: 'application/rss+xml', href: 'http://[bad' }),
    link({ type: 'application/rss+xml', href: '/feed', title: 'Main' }),
    link({ type: 'application/atom+xml', href: 'https://blog.test/feed' }),
    link({ type: 'application/rss+xml', href: 'javascript:alert(1)' }),
    link({ type: 'text/html', href: '/amp' }),
    link({ type: 'application/atom+xml', href: '/atom.xml' }),
  ]);
  const { feeds } = detect(listeners[0]);
  assert.deepEqual(JSON.parse(JSON.stringify(feeds.map(f => [f.href, f.title]))), [
    ['https://blog.test/feed', 'Main'],
    ['https://blog.test/atom.xml', 'Blog'],
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(sent)), [{ type: 'driftread:found', count: 2 }]);
});

test('running twice in the same page registers one listener', () => {
  const first = run([link({ type: 'application/rss+xml', href: '/feed' })]);
  const second = run(null, first.ctx);
  assert.equal(first.listeners.length + second.listeners.length, 1);
});

test('offers RSS 1.0 feeds declared as application/rdf+xml', () => {
  const { listeners } = run([link({ type: 'application/rdf+xml', href: '/index.rdf' })]);
  const { feeds } = detect(listeners[0]);
  assert.deepEqual(JSON.parse(JSON.stringify(feeds.map(f => f.href))), ['https://blog.test/index.rdf']);
});

test('offers JSON Feeds but not a plain application/json link', () => {
  const { listeners } = run([
    link({ type: 'application/feed+json', href: '/feed.json' }),
    link({ type: 'application/json', href: '/wp-json/wp/v2/posts/1' }),
  ]);
  const { feeds } = detect(listeners[0]);
  assert.deepEqual(JSON.parse(JSON.stringify(feeds.map(f => f.href))), ['https://blog.test/feed.json']);
});
