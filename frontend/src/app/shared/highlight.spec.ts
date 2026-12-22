import { highlightSegments, markTerms, queryTerms } from './highlight';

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

describe('queryTerms', () => {
  it('keeps phrases and words, drops excluded ones and or', () => {
    expect(queryTerms('rust "web assembly" -go OR 中文 -"bad phrase"')).toEqual(['rust', 'web assembly', '中文']);
    expect(queryTerms('   ')).toEqual([]);
  });
});

describe('markTerms', () => {
  it('marks every case-insensitive occurrence, a phrase before a word inside it', () => {
    expect(markTerms('Rust and WebAssembly: rust everywhere', ['rust', 'web', 'webassembly'])).toEqual([
      { text: 'Rust', hit: true },
      { text: ' and ', hit: false },
      { text: 'WebAssembly', hit: true },
      { text: ': ', hit: false },
      { text: 'rust', hit: true },
      { text: ' everywhere', hit: false },
    ]);
  });

  it('finds CJK words inside a title and leaves an unmatched title whole', () => {
    expect(markTerms('台灣半導體產業', ['半導體'])).toEqual([
      { text: '台灣', hit: false },
      { text: '半導體', hit: true },
      { text: '產業', hit: false },
    ]);
    expect(markTerms('Nothing here', ['rust'])).toEqual([{ text: 'Nothing here', hit: false }]);
    expect(markTerms('', ['rust'])).toEqual([]);
  });
});
