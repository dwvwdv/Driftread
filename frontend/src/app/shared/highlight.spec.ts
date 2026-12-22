import { highlightSegments } from './highlight';

describe('highlightSegments', () => {
  it('keeps matched terms and the spaces around them', () => {
    expect(highlightSegments('  The <b>rust</b> book and <b>Rust</b>aceans ')).toEqual([
      { text: 'The ', hit: false },
      { text: 'rust', hit: true },
      { text: ' book and ', hit: false },
      { text: 'Rust', hit: true },
      { text: 'aceans', hit: false },
    ]);
  });

  it('works for Chinese without inventing spaces', () => {
    expect(highlightSegments('今天的<b>開源</b>新聞')).toEqual([
      { text: '今天的', hit: false },
      { text: '開源', hit: true },
      { text: '新聞', hit: false },
    ]);
  });

  it('drops other tags and handles no matches or nothing', () => {
    expect(highlightSegments('plain <i>text</i>\n\nhere')).toEqual([{ text: 'plain text here', hit: false }]);
    expect(highlightSegments('A &amp; <b>B&#39;s</b>')).toEqual([
      { text: 'A & ', hit: false },
      { text: "B's", hit: true },
    ]);
    expect(highlightSegments(null)).toEqual([]);
    expect(highlightSegments('<b></b>')).toEqual([]);
  });
});
