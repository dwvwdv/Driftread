import { pageTitle } from './page-title';

describe('pageTitle', () => {
  it('uses the item name, collapsed and capped', () => {
    expect(pageTitle('  Hello\n  world ', '文章')).toBe('Hello world — 漂流閱讀 Driftread');
    expect(pageTitle('x'.repeat(200), '文章')).toBe('x'.repeat(120) + ' — 漂流閱讀 Driftread');
  });

  it('falls back to the page kind', () => {
    expect(pageTitle('', '文章')).toBe('文章 — 漂流閱讀 Driftread');
    expect(pageTitle(null, '信息源')).toBe('信息源 — 漂流閱讀 Driftread');
  });
});
