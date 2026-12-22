// Scan the current page for <link rel="alternate"> feed declarations and
// report them back to the extension. The popup injects it into the active tab
// every time it opens, so in one page it can run many times.
(function () {
  function detectFeeds() {
    const links = document.querySelectorAll('link[rel="alternate"]');
    const feeds = [];
    const seen = new Set();
    links.forEach((link) => {
      const type = (link.getAttribute('type') || '').toLowerCase();
      const href = link.getAttribute('href');
      if (!href) return;
      if (
        type.includes('rss') ||
        type.includes('atom') ||
        // RSS 1.0 and JSON Feed, which the server reads too.
        type === 'application/rdf+xml' ||
        type === 'application/feed+json' ||
        type === 'application/xml' ||
        type === 'text/xml'
      ) {
        // One malformed href must not hide the page's other feeds, and only
        // http(s) feeds can be imported.
        let absolute;
        try {
          absolute = new URL(href, document.baseURI);
        } catch {
          return;
        }
        if (absolute.protocol !== 'http:' && absolute.protocol !== 'https:') return;
        if (seen.has(absolute.href)) return;
        seen.add(absolute.href);
        feeds.push({
          href: absolute.href,
          title: link.getAttribute('title') || document.title,
          type,
        });
      }
    });
    return feeds;
  }

  // A second run (the popup re-injecting) must not add a second listener.
  if (globalThis.__driftreadContentListening) return;
  globalThis.__driftreadContentListening = true;

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg && msg.type === 'driftread:detect') {
      sendResponse({ feeds: detectFeeds(), pageUrl: location.href, pageTitle: document.title });
    }
    return true;
  });

  const found = detectFeeds();
  chrome.runtime.sendMessage({ type: 'driftread:found', count: found.length });
})();
