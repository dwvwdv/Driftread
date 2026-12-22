import { TestBed } from '@angular/core/testing';
import { RecentSearches } from './recent-searches';

describe('RecentSearches', () => {
  const KEY = 'driftread.search.recent';

  afterEach(() => localStorage.removeItem(KEY));

  function create(): RecentSearches {
    TestBed.resetTestingModule();
    return TestBed.inject(RecentSearches);
  }

  it('keeps the newest first, without repeats, at most eight', () => {
    const recent = create();
    for (const q of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i']) recent.add(q);
    recent.add('  C ');
    expect(recent.items()).toEqual(['C', 'i', 'h', 'g', 'f', 'e', 'd', 'b']);
    recent.add('   ');
    expect(recent.items().length).toBe(8);
  });

  it('survives a reload and clear removes it from storage', () => {
    create().add('半導體');
    const again = create();
    expect(again.items()).toEqual(['半導體']);
    again.clear();
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(again.items()).toEqual([]);
  });

  it('ignores a damaged stored value', () => {
    localStorage.setItem(KEY, '{"not":"a list"}');
    expect(create().items()).toEqual([]);
    localStorage.setItem(KEY, '[1, "ok", ""]');
    expect(create().items()).toEqual(['ok']);
  });
});
