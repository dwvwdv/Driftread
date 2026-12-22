import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { OfflineMode, OfflineReadingService } from '../../offline/offline-reading';
import { overlay } from '../../offline/offline-state';
import { OfflineAccountRecord } from '../../offline/offline-store';
import { ToastService } from '../../ui/toast/toast';
import { OfflineArticle } from './offline-article';

const record = (summary: string): OfflineAccountRecord => ({
  userId: 'user-a',
  cursor: 'c',
  updatedAt: Date.now(),
  pending: [{ articleId: 'a1', kind: 'favorite', enabled: true }],
  items: [
    {
      id: 'a1',
      feed_id: 'f1',
      feed_title: 'Feed One',
      title: 'Offline article',
      url: 'https://example.com/a1',
      summary,
      author: 'Ann',
      published_at: null,
      timeline_at: null,
      is_read: false,
      bookmark_types: [],
    },
  ],
});

describe('OfflineArticle', () => {
  function setup(
    id: string,
    data: OfflineAccountRecord | null,
    online = true,
    mode: OfflineMode = 'session',
  ) {
    const state = signal(data);
    const offline = {
      mode: signal(mode),
      online: signal(online),
      loaded: signal(true),
      error: signal<string | null>(null),
      items: computed(() => (state() ? overlay(state()!) : [])),
      setState: vi.fn().mockResolvedValue({ queued: true, replay: null }),
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [OfflineArticle],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ id })) } },
        { provide: OfflineReadingService, useValue: offline },
        { provide: ToastService, useValue: { info: vi.fn(), warning: vi.fn(), danger: vi.fn() } },
      ],
    });
    const fixture = TestBed.createComponent(OfflineArticle);
    fixture.detectChanges();
    return { el: fixture.nativeElement as HTMLElement, offline, fixture };
  }

  it('renders the cached summary through the sanitizer, never raw script', () => {
    const { el } = setup(
      'a1',
      record('<p>Safe <em>text</em></p><img src=x onerror="alert(1)"><script>alert(2)</script>'),
    );
    const prose = el.querySelector('.prose')!;
    expect(prose.querySelector('em')?.textContent).toBe('text');
    expect(prose.querySelector('script')).toBeNull();
    expect(prose.querySelector('img')?.getAttribute('onerror')).toBeNull();
    expect(el.textContent).toContain('待同步');
    const original = el.querySelector<HTMLAnchorElement>('a[target="_blank"]')!;
    expect(original.rel).toBe('noopener noreferrer');
  });

  it('links to the full online reader only when online', () => {
    expect(setup('a1', record('x')).el.textContent).toContain('線上閱讀全文');
    expect(setup('a1', record('x'), false).el.textContent).not.toContain('線上閱讀全文');
  });

  it('toggles favorite from the overlaid state', async () => {
    const { el, offline } = setup('a1', record('x'));
    [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('已收藏'))!.click();
    await vi.waitFor(() => expect(offline.setState).toHaveBeenCalledWith('a1', 'favorite', false));
  });

  it('explains a missing article instead of rendering stale data', () => {
    const { el } = setup('nope', record('x'));
    expect(el.textContent).toContain('離線快取裡沒有這篇文章');
  });

  it('shares the reader\'s text size, also for a read-only cache', () => {
    localStorage.removeItem('driftread_reader_text_scale');
    const { el, fixture } = setup('a1', record('x'), false, 'dormant');
    const article = () => el.querySelector<HTMLElement>('article.reader')!;
    expect(article().style.getPropertyValue('--read-scale')).toBe('1');
    el.querySelector<HTMLButtonElement>('app-text-size button[aria-label="放大文字"]')!.click();
    fixture.detectChanges();
    expect(article().style.getPropertyValue('--read-scale')).toBe('1.15');
    localStorage.removeItem('driftread_reader_text_scale');
  });

  it('offers no text size for a missing article', () => {
    const { el } = setup('nope', record('x'));
    expect(el.querySelector('app-text-size')).toBeNull();
  });

  it('hides actions for a dormant (read-only) cache', () => {
    const { el } = setup('a1', record('x'), false, 'dormant');
    expect(el.querySelectorAll('.actions button')).toHaveLength(0);
  });
});

describe('OfflineArticle neighbours', () => {
  const item = (id: string) => ({ ...record('<p>x</p>').items[0], id, title: `標題 ${id}` });

  function setup(id: string) {
    const data: OfflineAccountRecord = { ...record('<p>x</p>'), pending: [], items: [item('a'), item('b'), item('c')] };
    const offline = {
      mode: signal<OfflineMode>('session'),
      online: signal(true),
      loaded: signal(true),
      error: signal<string | null>(null),
      items: computed(() => overlay(data)),
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [OfflineArticle],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ id })) } },
        { provide: OfflineReadingService, useValue: offline },
        { provide: ToastService, useValue: { info: vi.fn(), warning: vi.fn(), danger: vi.fn() } },
      ],
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(OfflineArticle);
    fixture.detectChanges();
    return { root: fixture.nativeElement as HTMLElement, navigate };
  }

  it('offers the cached neighbours and walks them with j and k', () => {
    const { root, navigate } = setup('b');
    expect(root.querySelector('.walk .prev .title')?.textContent).toBe('標題 a');
    expect(root.querySelector('.walk .next .title')?.textContent).toBe('標題 c');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'j' }));
    expect(navigate).toHaveBeenCalledWith(['/me/offline', 'c'], { replaceUrl: true });
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k' }));
    expect(navigate).toHaveBeenLastCalledWith(['/me/offline', 'a'], { replaceUrl: true });
  });

  it('goes back to the list with u', () => {
    const { navigate } = setup('b');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'u' }));
    expect(navigate).toHaveBeenCalledWith(['/me/offline']);
  });

  it('shows only the neighbour there is at the ends of the list', () => {
    const { root, navigate } = setup('a');
    expect(root.querySelector('.walk .prev')).toBeNull();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k' }));
    expect(navigate).not.toHaveBeenCalled();
  });
});
