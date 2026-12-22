import { prepareArticleBody, promoteLazyImages } from './lazy-images';

describe('promoteLazyImages', () => {
  it('moves a lazy-loaded address into src when src is missing or a placeholder', () => {
    const out = promoteLazyImages(
      '<p><img data-src="https://x.example/a.jpg" src="data:image/gif;base64,R0lGOD"></p>' +
        '<img data-original="/b.jpg">' +
        '<img src="/img/placeholder.png" data-lazy-src="c.jpg">' +
        '<img src="https://x.example/real.jpg" data-src="https://x.example/other.jpg">',
    );
    const imgs = Array.from(new DOMParser().parseFromString(out, 'text/html').querySelectorAll('img'));
    expect(imgs.map((i) => i.getAttribute('src'))).toEqual([
      'https://x.example/a.jpg',
      '/b.jpg',
      'c.jpg',
      'https://x.example/real.jpg', // a real src is kept
    ]);
  });

  it('returns ordinary bodies unchanged', () => {
    const body = '<p>No images, but data-src in the text.</p>';
    expect(promoteLazyImages(body)).toBe(body);
    expect(promoteLazyImages('<img src="https://x.example/a.jpg">')).toBe('<img src="https://x.example/a.jpg">');
    expect(promoteLazyImages(null)).toBe('');
  });

  it('never runs the body: scripts stay inert text for the sanitizer', () => {
    (window as unknown as { pwned?: boolean }).pwned = false;
    promoteLazyImages('<img data-src="a.jpg" src="" onerror="window.pwned = true"><script>window.pwned = true</script>');
    expect((window as unknown as { pwned?: boolean }).pwned).toBe(false);
  });
});

describe('prepareArticleBody', () => {
  it('turns embedded players into links to them and drops non-web ones', () => {
    const out = prepareArticleBody(
      '<p>Watch:</p><iframe src="https://www.youtube.com/embed/abc" width="560"></iframe>' +
        '<iframe src="//player.vimeo.com/video/1"></iframe><iframe src="javascript:alert(1)"></iframe>' +
        '<img data-src="https://x.example/a.jpg">',
    );
    const doc = new DOMParser().parseFromString(out, 'text/html');
    expect(doc.querySelectorAll('iframe').length).toBe(0);
    expect(Array.from(doc.querySelectorAll('p.embed-link a')).map((a) => [a.getAttribute('href'), a.textContent])).toEqual([
      ['https://www.youtube.com/embed/abc', '嵌入內容：youtube.com'],
      ['https://player.vimeo.com/video/1', '嵌入內容：player.vimeo.com'],
    ]);
    expect(doc.querySelector('img')!.getAttribute('src')).toBe('https://x.example/a.jpg');
  });

  it('passes bodies without images or embeds through unchanged', () => {
    expect(prepareArticleBody('<p>text</p>')).toBe('<p>text</p>');
    expect(prepareArticleBody(undefined)).toBe('');
  });
});
