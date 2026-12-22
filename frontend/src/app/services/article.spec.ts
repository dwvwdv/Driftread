import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ArticleService, FeedPageMemory } from './article';
import { FeedWithArticles } from '../models';

describe('ArticleService source page memory', () => {
  let service: ArticleService;
  const memo = (overrides: Partial<FeedPageMemory> = {}): FeedPageMemory => ({
    feedId: 'feed-1',
    owner: 'user-1',
    feed: { id: 'feed-1', title: 'Feed' } as FeedWithArticles,
    articles: [],
    nextCursor: null,
    ...overrides,
  });

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(ArticleService);
  });

  afterEach(() => vi.useRealTimers());

  it('returns the page only for the same source and reader', () => {
    service.rememberFeedPage(memo());
    expect(service.restoreFeedPage('feed-1', 'user-1')?.feedId).toBe('feed-1');
    expect(service.restoreFeedPage('feed-2', 'user-1')).toBeNull();
    expect(service.restoreFeedPage('feed-1', 'user-2')).toBeNull();
    expect(service.restoreFeedPage('feed-1', null)).toBeNull();
  });

  it('forgets the page after ten minutes', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-22T00:00:00Z'));
    service.rememberFeedPage(memo());
    vi.setSystemTime(new Date('2026-12-22T00:09:59Z'));
    expect(service.restoreFeedPage('feed-1', 'user-1')).not.toBeNull();
    vi.setSystemTime(new Date('2026-12-22T00:10:01Z'));
    expect(service.restoreFeedPage('feed-1', 'user-1')).toBeNull();
  });
});
