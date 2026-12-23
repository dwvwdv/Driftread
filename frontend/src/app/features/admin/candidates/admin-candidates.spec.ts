import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { AdminCandidates } from './admin-candidates';
import { AdminService } from '../../../services/admin';
import { ConfirmService } from '../../../ui/confirm/confirm';
import { ToastService } from '../../../ui/toast/toast';
import {
  Feed,
  FeedCandidate,
  PaginatedFeedCandidates,
  SourceReview,
  SourceReviewBatchResult,
} from '../../../models';

const candidate = (i: number) =>
  ({
    id: `cand-${i}`,
    target_id: null,
    feed_url: `https://blog${i}.example.org/atom.xml`,
    title: `候選 ${i}`,
    website_url: null,
    source_host: `blog${i}.example.org`,
    referring_feed_count: 1,
    status: 'pending',
    feed_id: null,
    review_note: null,
    discovered_at: '2026-08-01T00:00:00Z',
    last_seen_at: null,
    reviewed_at: null,
  }) as FeedCandidate;

describe('AdminCandidates queue paging', () => {
  /** Requested (page, pageSize) pairs, so refetches can be asserted on. */
  let requests: [number, number][];
  let respondWith: PaginatedFeedCandidates;
  /** When set, list responses are held open here instead of resolving inline. */
  let held: Subject<PaginatedFeedCandidates>[] | null;

  function setup(initial: PaginatedFeedCandidates, page = 1, pageSize = 20) {
    requests = [];
    respondWith = initial;
    held = null;

    const admin = {
      reviewQueue: () => of(null),
      recentAdmissions: () => of({ items: [], limit: 10 }),
      latestSourceReviews: () => of({ items: [] }),
      listCandidates: (p: number, size: number) => {
        requests.push([p, size]);
        if (held) {
          const response = new Subject<PaginatedFeedCandidates>();
          held.push(response);
          return response;
        }
        return of(respondWith);
      },
      approveCandidate: () => of({ id: 'feed-1', title: '已入庫' } as Feed),
      rejectCandidate: () => of(candidate(99)),
      catalogCategories: () => of(['技術', '生活']),
    };

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [AdminCandidates],
      providers: [
        provideRouter([]),
        { provide: AdminService, useValue: admin },
        {
          provide: ToastService,
          useValue: { success: () => {}, info: () => {}, warning: () => {}, danger: () => {} },
        },
        { provide: ConfirmService, useValue: { ask: () => Promise.resolve(true) } },
      ],
    });

    const fixture = TestBed.createComponent(AdminCandidates);
    const reader = fixture.componentInstance as unknown as {
      candidates: () => FeedCandidate[];
      total: () => number;
      page: () => number;
      pageSize: () => number;
      loading: () => boolean;
      approve: (c: FeedCandidate) => void;
      onPage: (p: number) => void;
    };
    fixture.detectChanges();
    Object.assign(fixture.componentInstance, { pageSize: () => pageSize });
    if (page !== 1) reader.onPage(page);
    return { fixture, reader };
  }

  it('suggests the categories the catalog already uses', () => {
    const { fixture } = setup({ items: [candidate(1)], total: 1, page: 1, page_size: 20 });
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const input = el.querySelector<HTMLInputElement>('input[name="category"]')!;
    const list = el.querySelector<HTMLDataListElement>('#' + input.getAttribute('list'))!;
    expect([...list.querySelectorAll('option')].map((o) => o.value)).toEqual(['技術', '生活']);
  });

  it('lists the newest item titles the probe saw, as text', () => {
    const withSamples = { ...candidate(1), sample_titles: ['第一篇', '<b>不是標記</b>'] };
    const { fixture } = setup({
      items: [withSamples, candidate(2)],
      total: 2,
      page: 1,
      page_size: 20,
    });
    const lists = fixture.nativeElement.querySelectorAll('.samples');
    expect(lists).toHaveLength(1);
    const items = [...lists[0].querySelectorAll('li')].map((li) => (li as HTMLElement).textContent);
    expect(items).toEqual(['第一篇', '<b>不是標記</b>']);
    expect(lists[0].querySelector('b')).toBeNull();
  });

  it('scrolls to recent admissions locally without following the app base URL or reloading the queue', () => {
    const { fixture } = setup({ items: [candidate(1)], total: 1, page: 1, page_size: 20 });
    const region = fixture.nativeElement.querySelector('app-recent-admissions')
      .parentElement as HTMLElement;
    const options: (ScrollIntoViewOptions | boolean | undefined)[] = [];
    region.scrollIntoView = (value) => {
      options.push(value);
    };
    const before = requests.length;
    const locationBefore = window.location.href;
    const button = fixture.nativeElement.querySelector(
      'button[aria-controls="recent-admissions"]',
    ) as HTMLButtonElement;
    expect(button.textContent).toContain('查看近期收錄');
    button.click();
    expect(options).toEqual([{ block: 'start' }]);
    expect(window.location.href).toBe(locationBefore);
    expect(requests).toHaveLength(before);
    expect(fixture.nativeElement.querySelector('a[href="#recent-admissions"]')).toBeNull();
  });

  it('backfills from the server even while rows remain on the page', () => {
    // The queue is paginated with .range(offset, …) over status='pending', so
    // approving one row shifts every later row down an index. Keeping the short
    // page would leave the first candidate of page 2 sitting in a slot we are no
    // longer showing, and pressing Next would step straight over it.
    const { reader } = setup({
      items: [1, 2, 3].map(candidate),
      total: 25,
      page: 1,
      page_size: 20,
    });
    // What page 1 looks like once cand-1 is out: the shifted row joins the end.
    respondWith = { items: [2, 3, 4].map(candidate), total: 24, page: 1, page_size: 20 };
    const before = requests.length;

    reader.approve(candidate(1));

    expect(requests.length).toBe(before + 1);
    expect(reader.candidates().map((c) => c.id)).toEqual(['cand-2', 'cand-3', 'cand-4']);
  });

  it('backfills quietly, without swapping the list for the spinner', () => {
    // A teardown between every two decisions would take the row the operator is
    // reading off the screen mid-review.
    const { reader } = setup({
      items: [1, 2, 3].map(candidate),
      total: 25,
      page: 1,
      page_size: 20,
    });
    held = [];

    reader.approve(candidate(1));

    expect(held.length).toBe(1);
    expect(reader.loading()).toBe(false);
    expect(reader.candidates().map((c) => c.id)).toEqual(['cand-2', 'cand-3']);
  });

  it('ignores a backfill that is overtaken by a later one', () => {
    // Two quick approvals leave two backfills in flight. The first observed the
    // queue before the second approval landed, so applying it last would put the
    // already-approved row back on screen.
    const { reader } = setup({
      items: [1, 2, 3].map(candidate),
      total: 25,
      page: 1,
      page_size: 20,
    });
    held = [];

    reader.approve(candidate(1));
    reader.approve(candidate(2));
    expect(held.length).toBe(2);

    const [stale, latest] = held;
    latest.next({ items: [3, 4].map(candidate), total: 23, page: 1, page_size: 20 });
    stale.next({ items: [2, 3, 4].map(candidate), total: 24, page: 1, page_size: 20 });

    expect(reader.candidates().map((c) => c.id)).toEqual(['cand-3', 'cand-4']);
    expect(reader.total()).toBe(23);
  });

  it('refetches when the last row on a page is cleared but the queue is not empty', () => {
    // One row rendered, 5 pending server-side: emptying it must not read as
    // "queue empty" — the empty branch also hides the paginator.
    const { reader } = setup({ items: [candidate(1)], total: 5, page: 1, page_size: 20 });
    respondWith = { items: [2, 3, 4, 5].map(candidate), total: 4, page: 1, page_size: 20 };
    const before = requests.length;

    reader.approve(candidate(1));

    expect(requests.length).toBe(before + 1);
    expect(reader.candidates().length).toBe(4);
  });

  it('shows the empty state without refetching once the queue really is empty', () => {
    const { reader } = setup({ items: [candidate(1)], total: 1, page: 1, page_size: 20 });
    const before = requests.length;

    reader.approve(candidate(1));

    expect(reader.candidates()).toEqual([]);
    expect(reader.total()).toBe(0);
    expect(requests.length).toBe(before);
  });

  it('clamps the page when the shrunken total makes the current one invalid', () => {
    // On page 3 of 3 at 20/page; clearing it leaves 21 pending, i.e. 2 pages.
    const { reader } = setup({ items: [candidate(1)], total: 41, page: 3, page_size: 20 }, 3);
    respondWith = { items: [candidate(2)], total: 40, page: 2, page_size: 20 };
    reader.approve(candidate(1));

    expect(reader.page()).toBe(2);
    expect(requests.at(-1)?.[0]).toBe(2);
  });
  it('shows a failed queue as an error with a retry instead of the previous page', () => {
    const { fixture, reader } = setup({ items: [candidate(1)], total: 40, page: 1, page_size: 20 });
    held = [];
    reader.onPage(2);
    held[0].error(new Error('down'));
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(reader.candidates()).toEqual([]);
    expect(el.textContent).toContain('無法讀取候選');
    expect(el.textContent).not.toContain('沒有待審核的候選');

    held = null;
    respondWith = { items: [candidate(2)], total: 40, page: 2, page_size: 20 };
    [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === '重試')!.click();
    fixture.detectChanges();
    expect(reader.candidates().map((c) => c.id)).toEqual([candidate(2).id]);
    expect(el.textContent).not.toContain('無法讀取');
  });
});

describe('AdminCandidates source review', () => {
  const task = (status: SourceReview['status'] = 'ready'): SourceReview => ({
    id: 'r1',
    candidate_id: 'cand-1',
    status,
    engine: 'external_agent',
    ...(['awaiting_human', 'accepted', 'rejected', 'deferred', 'stale'].includes(status)
      ? {
          result: {
            decision:
              status === 'rejected'
                ? ('reject' as const)
                : status === 'deferred'
                  ? ('abstain' as const)
                  : ('accept' as const),
            confidence: 0.95,
            dimensions: { quality: 0.9, spam_probability: 0.01, relevance: 0.8 },
            reason_codes: ['rubric_passed'],
            rationale: '具備完整原創文章與明確來源。',
          },
        }
      : {}),
  });
  it('requeues stale or old missing-key work with the ordinary request and protects manual overrides', () => {
    const { component, calls, fixture } = setup({
      latestSourceReviews: () => of({ items: [task('stale')] }),
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('依目前政策重新申請');
    component.requestReview(candidate(1));
    expect(calls.request).toBe(1);
    expect(calls.retry).toBe(0);
    component.sourceReviews.set({
      'cand-1': { ...task('failed'), engine: 'jev', error_code: 'provider_key_missing' },
    });
    component.requestReview(candidate(1));
    expect(calls.request).toBe(2);
    component.sourceReviews.set({ 'cand-1': { ...task('stale'), manual_override: 'hold' } });
    component.requestReview(candidate(1));
    expect(calls.request).toBe(2);
    expect(calls.retry).toBe(0);
  });
  function setup(overrides: Record<string, unknown> = {}) {
    const calls = { request: 0, retry: 0, resolve: [] as string[], read: 0 };
    const admin = {
      recentAdmissions: () => of({ items: [], limit: 10 }),
      reviewQueue: () => of(null),
      listCandidates: () => of({ items: [candidate(1)], total: 1, page: 1, page_size: 20 }),
      latestSourceReviews: () => {
        calls.read++;
        return of({ items: [] });
      },
      requestSourceReview: () => {
        calls.request++;
        return of(task('requested'));
      },
      retrySourceReview: () => {
        calls.retry++;
        return of(task('requested'));
      },
      judgeSourceReview: (_id: string, assessment: string, decision?: string) => {
        calls.resolve.push(assessment + (decision ? ':' + decision : ''));
        return of(task('deferred'));
      },
      catalogCategories: () => of([]),
      ...overrides,
    };
    TestBed.configureTestingModule({
      imports: [AdminCandidates],
      providers: [
        { provide: AdminService, useValue: admin },
        { provide: ConfirmService, useValue: { ask: () => Promise.resolve(true) } },
        {
          provide: ToastService,
          useValue: { info: () => {}, warning: () => {}, success: () => {} },
        },
      ],
    });
    const fixture = TestBed.createComponent(AdminCandidates);
    fixture.detectChanges();
    const component = fixture.componentInstance as unknown as {
      sourceReviews: {
        (): Record<string, SourceReview | null>;
        set: (v: Record<string, SourceReview | null>) => void;
      };
      requestReview: (c: FeedCandidate, retry?: boolean) => void;
      judgeReview: (
        c: FeedCandidate,
        assessment: 'agree' | 'disagree',
        decision?: 'accept' | 'reject',
      ) => Promise<void>;
      canJudge: (c: FeedCandidate) => boolean;
      canAgree: (c: FeedCandidate) => boolean;
      canManual: (c: FeedCandidate) => boolean;
      load: (quiet?: boolean) => void;
      onPage: (page: number) => void;
      reviewErrors: { (): Set<string>; set: (v: Set<string>) => void };
      candidates: () => FeedCandidate[];
      selected: () => Set<string>;
      status: () => string;
      total: () => number;
      batchNotice: () => string;
      toggleGroup: (items: FeedCandidate[], checked: boolean) => void;
      allSelected: (items: FeedCandidate[]) => boolean;
      changeStatus: (status: 'pending' | 'held' | 'awaiting_human') => void;
      eligibleCandidates: (
        action: 'request' | 'retry' | 'agree' | 'disagree' | 'manual',
      ) => FeedCandidate[];
      batchRequest: (retry?: boolean) => void;
      batchJudge: (assessment: 'agree' | 'disagree') => Promise<void>;
      bulk: (action: 'approve' | 'hold' | 'reject') => Promise<void>;
      approve: (c: FeedCandidate) => void;
      hold: (c: FeedCandidate) => void;
      reject: (c: FeedCandidate) => Promise<void>;
    };
    return { component, fixture, calls };
  }

  it('requests a server-filtered awaiting-human page and clears selection when switching status', () => {
    const statuses: string[] = [];
    const { component, fixture } = setup({
      listCandidates: (_page: number, _size: number, status: string) => {
        statuses.push(status);
        return of({
          items: status === 'awaiting_human' ? [] : [candidate(1)],
          total: status === 'awaiting_human' ? 0 : 1,
        });
      },
    });
    component.toggleGroup(component.candidates(), true);
    expect(component.allSelected(component.candidates())).toBe(true);
    component.changeStatus('awaiting_human');
    fixture.detectChanges();
    expect(statuses).toEqual(['pending', 'awaiting_human']);
    expect(component.selected().size).toBe(0);
    expect(component.allSelected([])).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('沒有待複審的候選');
  });

  it.each([false, true])(
    'sends only eligible selected candidates in one batch (retry=%s)',
    (retry) => {
      const batches: {
        ids: string[];
        retry: boolean;
        expectedReviewIds?: Record<string, string>;
      }[] = [];
      const response = new Subject<SourceReviewBatchResult>();
      const { component } = setup({
        listCandidates: () =>
          of({
            items: [1, 2, 3, 4, 5, 6, 7].map((i) => ({
              ...candidate(i),
              manual_override: i === 7 ? 'hold' : null,
            })),
            total: 7,
          }),
        latestSourceReviews: () =>
          of({
            items: [
              { ...task('failed'), candidate_id: 'cand-2' },
              { ...task('leased'), candidate_id: 'cand-3' },
              { ...task('awaiting_human'), candidate_id: 'cand-4' },
              { ...task('failed'), candidate_id: 'cand-5', manual_override: 'reject' },
            ],
          }),
        batchRequestSourceReviews: (
          ids: string[],
          retry: boolean,
          expectedReviewIds?: Record<string, string>,
        ) => {
          batches.push({ ids, retry, expectedReviewIds });
          return response;
        },
      });
      component.reviewErrors.set(new Set(['cand-6']));
      component.toggleGroup(component.candidates(), true);
      component.batchRequest(retry);
      component.batchRequest(retry);
      component.requestReview(candidate(1));
      expect(batches).toEqual([
        {
          ids: [retry ? 'cand-2' : 'cand-1'],
          retry,
          expectedReviewIds: retry ? { 'cand-2': 'r1' } : undefined,
        },
      ]);
    },
  );

  it.each(['agree', 'disagree'] as const)(
    'judges only selected eligible reviews with %s',
    async (assessment) => {
      const batches: unknown[] = [];
      const { component } = setup({
        listCandidates: () =>
          of({
            items: [1, 2, 3, 4].map((i) => ({
              ...candidate(i),
              manual_override: i === 3 ? 'hold' : null,
            })),
            total: 4,
          }),
        latestSourceReviews: () =>
          of({
            items: [1, 2, 3, 4].map((i) => ({
              ...task(i === 4 ? 'failed' : 'awaiting_human'),
              id: `r${i}`,
              candidate_id: `cand-${i}`,
            })),
          }),
        judgeSourceReviews: (ids: string[], assessment: string) => {
          batches.push({ ids, assessment });
          return new Subject<SourceReviewBatchResult>();
        },
      });
      component.changeStatus('awaiting_human');
      component.toggleGroup(component.candidates(), true);
      await component.batchJudge(assessment);
      await component.judgeReview(candidate(1), 'agree');
      expect(batches).toEqual([{ ids: ['r1', 'r2'], assessment }]);
    },
  );

  it('reports partial batch failures and preserves only failed selections after refresh', () => {
    const response = new Subject<SourceReviewBatchResult>();
    const { component, fixture } = setup({
      listCandidates: () => of({ items: [candidate(1), candidate(2)], total: 2 }),
      batchRequestSourceReviews: () => response,
    });
    component.toggleGroup(component.candidates(), true);
    component.batchRequest();
    response.next({
      items: [
        { candidate_id: 'cand-1', ok: true, review: task('requested') },
        { candidate_id: 'cand-2', ok: false, status_code: 409, detail: 'raw-internal-error' },
      ],
      succeeded: 1,
      failed: 1,
    });
    fixture.detectChanges();
    expect([...component.selected()]).toEqual(['cand-2']);
    expect(component.batchNotice()).toContain('成功 1 項，失敗 1 項');
    expect(fixture.nativeElement.textContent).not.toContain('raw-internal-error');
  });

  it('maps a failed review ID back to the selected candidate after batch judgment', async () => {
    const response = new Subject<SourceReviewBatchResult>();
    const { component } = setup({
      latestSourceReviews: () => of({ items: [task('awaiting_human')] }),
      judgeSourceReviews: () => response,
    });
    component.toggleGroup(component.candidates(), true);
    await component.batchJudge('agree');
    response.next({
      items: [{ review_id: 'r1', ok: false, status_code: 409, detail: {} }],
      succeeded: 0,
      failed: 1,
    });
    expect([...component.selected()]).toEqual(['cand-1']);
  });

  it('recovers from a whole-batch failure and keeps submitted selections for inspection', () => {
    const response = new Subject<SourceReviewBatchResult>();
    const { component } = setup({ batchRequestSourceReviews: () => response });
    component.toggleGroup(component.candidates(), true);
    component.batchRequest();
    response.error(new HttpErrorResponse({ status: 503 }));
    expect(component.batchNotice()).toContain('批次作業未完成');
    expect([...component.selected()]).toEqual(['cand-1']);
    expect(component.eligibleCandidates('request')).toHaveLength(1);
  });

  it('blocks all manual single and batch actions while an AI batch is running', async () => {
    const writes: string[] = [];
    const { component } = setup({
      batchRequestSourceReviews: () => new Subject<SourceReviewBatchResult>(),
      approveCandidate: () => {
        writes.push('approve');
        return of({});
      },
      holdCandidate: () => {
        writes.push('hold');
        return of({});
      },
      rejectCandidate: () => {
        writes.push('reject');
        return of({});
      },
    });
    component.toggleGroup(component.candidates(), true);
    component.batchRequest();
    component.approve(candidate(1));
    component.hold(candidate(1));
    await component.reject(candidate(1));
    await component.bulk('approve');
    expect(writes).toEqual([]);
  });

  it('blocks batches while a manual single action is running and fences older candidate reads', async () => {
    const write = new Subject<Feed>();
    const staleList = new Subject<PaginatedFeedCandidates>();
    const batches: unknown[] = [];
    const { component } = setup({
      approveCandidate: () => write,
      batchRequestSourceReviews: () => {
        batches.push(true);
        return of({});
      },
    });
    component.toggleGroup(component.candidates(), true);
    TestBed.inject(AdminService).listCandidates = () => staleList;
    component.load(true);
    component.approve(candidate(1));
    component.batchRequest();
    await component.bulk('reject');
    staleList.next({ items: [candidate(2)], total: 2, page: 1, page_size: 20 });
    expect(component.candidates().map(({ id }) => id)).toEqual(['cand-1']);
    expect(batches).toEqual([]);
  });

  it('keeps a newly selected status page intact when an earlier manual action finishes', () => {
    const write = new Subject<Feed>();
    const { component } = setup({ approveCandidate: () => write });
    component.approve(candidate(1));
    TestBed.inject(AdminService).listCandidates = () =>
      of({ items: [{ ...candidate(2), status: 'held' }], total: 1, page: 1, page_size: 20 });
    component.changeStatus('held');
    write.next({ id: 'feed-1', title: '已入庫' } as Feed);
    expect(component.status()).toBe('held');
    expect(component.candidates().map(({ id }) => id)).toEqual(['cand-2']);
    expect(component.total()).toBe(1);
  });

  it.each(['approve', 'hold', 'reject'] as const)(
    'limits manual bulk %s to two in-flight requests and continues after an item fails',
    async (action) => {
      const responses: Subject<unknown>[] = [];
      const notices: string[] = [];
      const { component } = setup({
        listCandidates: () => of({ items: [1, 2, 3, 4, 5].map(candidate), total: 5 }),
        [`${action}Candidate`]: () => {
          const response = new Subject<unknown>();
          responses.push(response);
          return response;
        },
      });
      TestBed.inject(ToastService).info = (message: string) => {
        notices.push(message);
      };
      component.toggleGroup(component.candidates(), true);
      await component.bulk(action);
      const active = () => responses.filter((response) => response.observed).length;
      expect(active()).toBe(2);
      expect(responses[2].observed).toBe(false);
      for (let i = 0; i < responses.length; i++) {
        expect(responses[i].observed).toBe(true);
        if (i === 1) responses[i].error(new HttpErrorResponse({ status: 409 }));
        else {
          responses[i].next({});
          responses[i].complete();
        }
        expect(active()).toBeLessThanOrEqual(2);
      }
      expect(active()).toBe(0);
      expect(notices).toEqual(['批量作業完成：4/5']);
    },
  );

  it('locks manual batch confirmation immediately and unlocks after cancellation', async () => {
    const { component, fixture, calls } = setup();
    Object.assign(fixture.componentInstance, { blockHostOnReject: true });
    let respond!: (value: boolean) => void;
    TestBed.inject(ConfirmService).ask = () =>
      new Promise<boolean>((resolve) => (respond = resolve));
    component.toggleGroup(component.candidates(), true);
    const pending = component.bulk('reject');
    component.requestReview(candidate(1));
    component.batchRequest();
    expect(calls.request).toBe(0);
    respond(false);
    await pending;
    component.requestReview(candidate(1));
    expect(calls.request).toBe(1);
  });

  it('cancels old summary reads when a batch starts and ignores their late results', () => {
    const old = new Subject<{ items: SourceReview[] }>();
    const write = new Subject<SourceReviewBatchResult>();
    let reads = 0;
    const { component } = setup({
      latestSourceReviews: () => (++reads === 1 ? old : of({ items: [task('requested')] })),
      batchRequestSourceReviews: () => write,
    });
    component.sourceReviews.set({ 'cand-1': null });
    component.toggleGroup(component.candidates(), true);
    component.batchRequest();
    expect(old.observed).toBe(false);
    write.next({
      items: [{ candidate_id: 'cand-1', ok: true, review: task('requested') }],
      succeeded: 1,
      failed: 0,
    });
    old.next({ items: [task('failed')] });
    expect(component.sourceReviews()['cand-1']?.status).toBe('requested');
  });

  it.each([20, 50])('reads %i candidates in one batch and maps missing reviews to null', (size) => {
    const ids: string[][] = [];
    const { component } = setup({
      listCandidates: () =>
        of({ items: Array.from({ length: size }, (_, i) => candidate(i + 1)), total: size }),
      latestSourceReviews: (candidateIds: string[]) => {
        ids.push(candidateIds);
        return of({ items: [{ ...task(), candidate_id: 'cand-2' }] });
      },
      listSourceReviews: () => {
        throw new Error('Per-candidate review reads must not be used');
      },
    });
    expect(ids).toEqual([Array.from({ length: size }, (_, i) => `cand-${i + 1}`)]);
    expect(component.sourceReviews()['cand-2']?.id).toBe('r1');
    expect(component.sourceReviews()['cand-1']).toBeNull();
    expect(Object.keys(component.sourceReviews())).toHaveLength(size);
  });

  it('does not request reviews for an empty candidate page', () => {
    const { calls } = setup({ listCandidates: () => of({ items: [], total: 0 }) });
    expect(calls.read).toBe(0);
  });

  it('marks every candidate after a batch failure and clears errors after a successful reload', () => {
    const response = new Subject<{ items: SourceReview[] }>();
    const { component, fixture, calls } = setup({
      listCandidates: () => of({ items: [candidate(1), candidate(2)], total: 2 }),
      latestSourceReviews: () => response,
    });
    response.error(new HttpErrorResponse({ status: 503 }));
    fixture.detectChanges();
    expect([...component.reviewErrors()]).toEqual(['cand-1', 'cand-2']);
    expect(fixture.nativeElement.textContent.match(/無法讀取評審狀態/g)).toHaveLength(2);
    component.requestReview(candidate(1));
    component.requestReview(candidate(2));
    expect(calls.request).toBe(0);
    TestBed.inject(AdminService).latestSourceReviews = () => of({ items: [] });
    component.load();
    expect(component.reviewErrors().size).toBe(0);
    expect(component.sourceReviews()).toEqual({ 'cand-1': null, 'cand-2': null });
  });

  it.each([false, true])(
    'cancels the previous batch immediately when reloading (quiet=%s)',
    (quiet) => {
      const old = new Subject<{ items: SourceReview[] }>();
      const latest = new Subject<{ items: SourceReview[] }>();
      let reads = 0;
      const { component } = setup({ latestSourceReviews: () => (++reads === 1 ? old : latest) });
      const list = new Subject<PaginatedFeedCandidates>();
      TestBed.inject(AdminService).listCandidates = () => list;
      expect(old.observed).toBe(true);
      component.load(quiet);
      expect(old.observed).toBe(false);
      expect(latest.observed).toBe(false);
      list.next({ items: [candidate(1)], total: 1, page: 1, page_size: 20 });
      latest.next({ items: [task('requested')] });
      old.next({ items: [] });
      expect(component.sourceReviews()['cand-1']?.status).toBe('requested');
    },
  );

  it('cancels the previous page batch and ignores its late response', () => {
    const old = new Subject<{ items: SourceReview[] }>();
    const latest = new Subject<{ items: SourceReview[] }>();
    let reads = 0;
    const { component } = setup({
      listCandidates: (page: number) => of({ items: [candidate(page)], total: 40 }),
      latestSourceReviews: () => (++reads === 1 ? old : latest),
    });
    component.onPage(2);
    expect(old.observed).toBe(false);
    latest.next({ items: [{ ...task(), candidate_id: 'cand-2' }] });
    old.next({ items: [task('failed')] });
    expect(component.sourceReviews()['cand-1']).toBeUndefined();
    expect(component.sourceReviews()['cand-2']?.status).toBe('ready');
  });

  it('cancels an old batch when an action starts and excludes busy rows from later reads', () => {
    const old = new Subject<{ items: SourceReview[] }>();
    const write = new Subject<SourceReview>();
    const ids: string[][] = [];
    const { component } = setup({
      listCandidates: () => of({ items: [candidate(1), candidate(2)], total: 2 }),
      latestSourceReviews: (candidateIds: string[]) => {
        ids.push(candidateIds);
        return ids.length === 1 ? old : of({ items: ids.length === 2 ? [] : [task('requested')] });
      },
      requestSourceReview: () => write,
    });
    component.sourceReviews.set({ 'cand-1': null });
    component.requestReview(candidate(1));
    expect(old.observed).toBe(false);
    component.load(true);
    expect(ids[1]).toEqual(['cand-2']);
    write.next(task('requested'));
    expect(ids[2]).toEqual(['cand-1', 'cand-2']);
    old.next({ items: [task('failed')] });
    expect(component.sourceReviews()['cand-1']?.status).toBe('requested');
  });

  it('requests one task, guards double clicks, and refreshes using reads only', () => {
    const response = new Subject<SourceReview>();
    let requests = 0;
    const { component } = setup({
      requestSourceReview: () => {
        requests++;
        return response;
      },
      latestSourceReviews: () => of({ items: [task('requested')] }),
    });
    // Start from a known empty task list, as returned by the first review read.
    component.sourceReviews.set({ 'cand-1': null });
    component.requestReview(candidate(1));
    component.requestReview(candidate(1));
    expect(requests).toBe(1);
    response.next(task('requested'));
    expect(component.sourceReviews()['cand-1']?.status).toBe('requested');
    expect(requests).toBe(1);
  });

  it('shows structured results and permits explicit retry only for recoverable tasks', () => {
    const { component, fixture, calls } = setup({
      latestSourceReviews: () =>
        of({
          items: [
            {
              ...task('failed'),
              result: {
                decision: 'abstain',
                confidence: 0.5,
                dimensions: { quality: 0.4, spam_probability: 0.1, relevance: 0.8 },
                reason_codes: ['insufficient_sample'],
              },
            },
          ],
        }),
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('服務失敗');
    expect(fixture.nativeElement.textContent).toContain('AI 建議：暫緩');
    expect(fixture.nativeElement.textContent).toContain('樣本不足');
    component.requestReview(candidate(1), true);
    expect(calls.retry).toBe(1);
    component.sourceReviews.set({ 'cand-1': task('leased') });
    component.requestReview(candidate(1), true);
    expect(calls.retry).toBe(1);
  });

  it('judges human review through its dedicated endpoint and protects manual overrides', async () => {
    const { component, calls } = setup({
      latestSourceReviews: () => of({ items: [task('awaiting_human')] }),
    });
    await component.judgeReview(candidate(1), 'agree');
    expect(calls.resolve).toEqual(['agree']);
    component.sourceReviews.set({ 'cand-1': task('failed') });
    component.requestReview({ ...candidate(1), manual_override: 'hold' }, true);
    expect(calls.retry).toBe(0);
  });

  it('ignores old review reads that finish after a submitted request', () => {
    const old = new Subject<{ items: SourceReview[] }>();
    let readCount = 0;
    const { component } = setup({
      latestSourceReviews: () => (++readCount === 1 ? old : of({ items: [task('requested')] })),
    });
    component.sourceReviews.set({ 'cand-1': null });
    component.requestReview(candidate(1));
    old.next({ items: [] });
    expect(component.sourceReviews()['cand-1']?.status).toBe('requested');
  });

  it('does not offer a fresh task after a failed state read and cancels reads on leaving', () => {
    const response = new Subject<{ items: SourceReview[] }>();
    const { component, fixture } = setup({ latestSourceReviews: () => response });
    response.error(new Error('offline'));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('無法讀取評審狀態');
    expect(
      Array.from(
        fixture.nativeElement.querySelectorAll('.candidate-card button'),
        (button: unknown) => (button as HTMLElement).textContent?.trim(),
      ),
    ).not.toContain('請求 AI 評審');
    const pending = new Subject<{ items: SourceReview[] }>();
    TestBed.inject(AdminService).latestSourceReviews = () => pending;
    component.load();
    fixture.destroy();
    pending.next({ items: [task()] });
    expect(component.sourceReviews()['cand-1']).toBeUndefined();
  });
  it.each([
    ['provider_key_missing', '尚未設定 Jev 金鑰'],
    ['budget_exceeded', '模型預算已達上限'],
    ['provider_outcome_unknown', '請求逾時或中斷'],
    ['request_unknown_paused', '已暫停'],
    ['provider_http_error', '模型服務未成功回應'],
    ['sample_fetch_failed', '無法取得來源樣本'],
    ['provider_model_unsupported', '模型版本尚未支援'],
  ])('shows an actionable safe explanation for %s', (code, message) => {
    const { fixture } = setup({
      latestSourceReviews: () => of({ items: [{ ...task('failed'), error_code: code }] }),
    });
    expect(fixture.nativeElement.textContent).toContain(message);
    expect(fixture.nativeElement.textContent).not.toContain(code);
  });

  it('keeps unknown provider error text out of the UI', () => {
    const { fixture } = setup({
      latestSourceReviews: () =>
        of({ items: [{ ...task('failed'), error_code: 'raw-secret-provider-error' }] }),
    });
    expect(fixture.nativeElement.textContent).toContain('請檢查服務狀態後重試');
    expect(fixture.nativeElement.textContent).not.toContain('raw-secret-provider-error');
  });

  it('explains deferred review even without an operational error code', () => {
    const { fixture } = setup({ latestSourceReviews: () => of({ items: [task('deferred')] }) });
    expect(fixture.nativeElement.textContent).toContain('樣本或評審結果未達收錄門檻');
  });
  it('allows retrying a model rejection after policy changes while protecting manual rejection', () => {
    const { component, fixture, calls } = setup({
      latestSourceReviews: () => of({ items: [task('rejected')] }),
    });
    expect(fixture.nativeElement.textContent).toContain('重試 AI 評審');
    component.requestReview(candidate(1), true);
    expect(calls.retry).toBe(1);
    component.sourceReviews.set({ 'cand-1': { ...task('rejected'), manual_override: 'reject' } });
    fixture.detectChanges();
    expect(
      Array.from(
        fixture.nativeElement.querySelectorAll('.candidate-card button'),
        (button: unknown) => (button as HTMLElement).textContent?.trim(),
      ),
    ).not.toContain('重試 AI 評審');
    component.requestReview(candidate(1), true);
    expect(calls.retry).toBe(1);
  });
  it.each(['accept', 'reject', 'abstain'] as const)(
    'makes MCP %s result prominent without generic manual buttons',
    (decision) => {
      const review = task('awaiting_human');
      review.result!.decision = decision;
      review.result!.reason_codes = ['original_reporting', 'future_reason_code'];
      review.updated_at = '2026-10-16T08:00:00Z';
      const { fixture } = setup({ latestSourceReviews: () => of({ items: [review] }) });
      const card = fixture.nativeElement.querySelector('.candidate-card') as HTMLElement;
      expect(card.querySelector('.engine')!.textContent).toContain('MCP · 外部 AI 評審');
      expect(card.querySelector('h3')!.textContent).toContain(
        { accept: '收錄', reject: '不收錄', abstain: '暫緩' }[decision],
      );
      expect(card.textContent).toContain('具備完整原創文章與明確來源。');
      expect(card.textContent).toContain('原創報導');
      expect(card.textContent).toContain('future_reason_code');
      expect(card.textContent).toContain('95%');
      expect(card.textContent).toContain('2026/10/16');
      const buttons = Array.from(card.querySelectorAll('button'), (button) =>
        button.textContent!.trim(),
      );
      expect(buttons).toContain('同意決策');
      expect(buttons).toContain('拒絕決策');
      expect(buttons).not.toContain('手動收錄');
      expect(buttons).not.toContain('手動拒絕來源');
      expect(buttons).not.toContain('手動保留');
    },
  );

  it.each(['accept', 'reject'] as const)(
    'disagreeing with AI %s confirms the opposite destination and records disagreement',
    async (decision) => {
      const review = task('awaiting_human');
      review.result!.decision = decision;
      const { component, calls } = setup({ latestSourceReviews: () => of({ items: [review] }) });
      const confirmations: { body: string; confirmLabel?: string }[] = [];
      TestBed.inject(ConfirmService).ask = (options) => {
        confirmations.push(options);
        return Promise.resolve(true);
      };
      await component.judgeReview(candidate(1), 'disagree');
      expect(calls.resolve).toEqual(['disagree']);
      expect(confirmations[0].confirmLabel).toBe(
        decision === 'accept' ? '拒絕來源，離開候審區' : '收錄此來源',
      );
      expect(confirmations[0].body).toContain('人工不同意 AI');
    },
  );

  it.each(['accept', 'reject'] as const)(
    'requires an explicit human %s decision to disagree with abstention',
    async (decision) => {
      const review = task('deferred');
      const { component, fixture, calls } = setup({
        latestSourceReviews: () => of({ items: [review] }),
      });
      await component.judgeReview(candidate(1), 'disagree');
      fixture.detectChanges();
      expect(calls.resolve).toEqual([]);
      expect(fixture.nativeElement.querySelector('fieldset')!.textContent).toContain(
        '你的不同決定是',
      );
      await component.judgeReview(candidate(1), 'disagree', decision);
      expect(calls.resolve).toEqual([`disagree:${decision}`]);
    },
  );

  it('agrees with abstention by confirming that the source is held', async () => {
    const { component, calls } = setup({
      latestSourceReviews: () => of({ items: [task('deferred')] }),
    });
    let label = '';
    TestBed.inject(ConfirmService).ask = (options) => {
      label = options.confirmLabel!;
      return Promise.resolve(true);
    };
    await component.judgeReview(candidate(1), 'agree');
    expect(label).toBe('保留來源，暫不收錄');
    expect(calls.resolve).toEqual(['agree']);
  });

  it('blocks accepting an AI accept result that did not pass collection policy', async () => {
    const review = task('deferred');
    review.result!.decision = 'accept';
    const { component, fixture, calls } = setup({
      latestSourceReviews: () => of({ items: [review] }),
    });
    component.toggleGroup(component.candidates(), true);
    expect(component.eligibleCandidates('agree')).toHaveLength(0);
    expect(component.eligibleCandidates('disagree')).toHaveLength(1);
    await component.judgeReview(candidate(1), 'agree');
    expect(calls.resolve).toEqual([]);
    expect(fixture.nativeElement.textContent).toContain('未通過服務端收錄門檻');
  });

  it.each(['leased', 'stale'] as const)(
    'prevents manual and AI judgments on %s tasks',
    async (status) => {
      const writes: string[] = [];
      const { component, fixture, calls } = setup({
        latestSourceReviews: () => of({ items: [task(status)] }),
        approveCandidate: () => {
          writes.push('approve');
          return of({});
        },
        holdCandidate: () => {
          writes.push('hold');
          return of({});
        },
        rejectCandidate: () => {
          writes.push('reject');
          return of({});
        },
      });
      component.toggleGroup(component.candidates(), true);
      component.approve(candidate(1));
      component.hold(candidate(1));
      await component.reject(candidate(1));
      await component.bulk('approve');
      await component.judgeReview(candidate(1), 'agree');
      expect(writes).toEqual([]);
      expect(calls.resolve).toEqual([]);
      expect(component.eligibleCandidates('manual')).toHaveLength(0);
      expect(fixture.nativeElement.querySelector('.manual-actions')).toBeNull();
      if (status === 'stale') expect(fixture.nativeElement.textContent).toContain('歷史結果已失效');
    },
  );

  it.each(['requested', 'preparing', 'ready'] as const)(
    'lets the operator decide a candidate whose review is still waiting (%s)',
    async (status) => {
      const writes: string[] = [];
      const { component, fixture, calls } = setup({
        latestSourceReviews: () => of({ items: [{ ...task(status), result: null }] }),
        approveCandidate: () => {
          writes.push('approve');
          return of({ id: 'feed-1', title: '已入庫' });
        },
      });
      fixture.detectChanges();
      expect(component.canManual(candidate(1))).toBe(true);
      component.toggleGroup(component.candidates(), true);
      expect(component.eligibleCandidates('manual')).toHaveLength(1);
      expect(fixture.nativeElement.querySelector('.manual-actions')?.textContent).toContain(
        'AI 還沒有決策',
      );
      component.approve(candidate(1));
      expect(writes).toEqual(['approve']);
      // Agreeing with a result that does not exist yet stays impossible.
      await component.judgeReview(candidate(1), 'agree');
      expect(calls.resolve).toEqual([]);
    },
  );

  it('points out reviews that no external agent has picked up for over an hour', () => {
    const old = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
    const recent = new Date().toISOString();
    const waiting = setup({
      latestSourceReviews: () => of({ items: [{ ...task('ready'), created_at: old }] }),
    });
    waiting.fixture.detectChanges();
    expect(waiting.fixture.nativeElement.querySelector('[data-agent-wait]')?.textContent).toContain(
      '1 筆評審等外部 Agent 領取超過一小時',
    );
    TestBed.resetTestingModule();
    const fresh = setup({
      latestSourceReviews: () => of({ items: [{ ...task('ready'), created_at: recent }] }),
    });
    fresh.fixture.detectChanges();
    expect(fresh.fixture.nativeElement.querySelector('[data-agent-wait]')).toBeNull();
  });

  it.each(['failed', 'deferred'] as const)(
    'allows manual fallback when %s has no AI result',
    (status) => {
      const { component, fixture } = setup({
        latestSourceReviews: () => of({ items: [{ ...task(status), result: null }] }),
      });
      expect(component.canManual(candidate(1))).toBe(true);
      expect(component.canJudge(candidate(1))).toBe(false);
      expect(fixture.nativeElement.textContent).toContain('尚無有效 AI 決策');
      expect(fixture.nativeElement.querySelector('.manual-actions')).not.toBeNull();
    },
  );

  it('sends mixed AI judgments without flattening them into a single accept or reject decision', async () => {
    const submitted: unknown[] = [];
    const reviews = ['accept', 'reject', 'abstain'].map(
      (decision, index) =>
        ({
          ...task('awaiting_human'),
          id: `r${index + 1}`,
          candidate_id: `cand-${index + 1}`,
          result: { ...task('awaiting_human').result!, decision },
        }) as SourceReview,
    );
    const { component, fixture } = setup({
      listCandidates: () => of({ items: [1, 2, 3].map(candidate), total: 3 }),
      latestSourceReviews: () => of({ items: reviews }),
      judgeSourceReviews: (ids: string[], assessment: string, decision?: string) => {
        submitted.push({ ids, assessment, decision });
        return new Subject<SourceReviewBatchResult>();
      },
    });
    component.toggleGroup(component.candidates(), true);
    fixture.detectChanges();
    expect(component.eligibleCandidates('agree')).toHaveLength(3);
    expect(component.eligibleCandidates('disagree')).toHaveLength(2);
    expect(fixture.nativeElement.textContent).toContain('收錄 1、不收錄 1、暫緩 1');
    await component.batchJudge('agree');
    expect(submitted).toEqual([
      { ids: ['r1', 'r2', 'r3'], assessment: 'agree', decision: undefined },
    ]);
  });

  it('excludes abstention from batch disagreement and preserves each binary opposite', async () => {
    const submitted: unknown[] = [];
    const reviews = ['accept', 'reject', 'abstain'].map(
      (decision, index) =>
        ({
          ...task('awaiting_human'),
          id: `r${index + 1}`,
          candidate_id: `cand-${index + 1}`,
          result: { ...task('awaiting_human').result!, decision },
        }) as SourceReview,
    );
    const { component } = setup({
      listCandidates: () => of({ items: [1, 2, 3].map(candidate), total: 3 }),
      latestSourceReviews: () => of({ items: reviews }),
      judgeSourceReviews: (ids: string[], assessment: string) => {
        submitted.push({ ids, assessment });
        return new Subject<SourceReviewBatchResult>();
      },
    });
    component.toggleGroup(component.candidates(), true);
    await component.batchJudge('disagree');
    expect(submitted).toEqual([{ ids: ['r1', 'r2'], assessment: 'disagree' }]);
  });

  it('locks judgments during confirmation and permits trying again after cancellation', async () => {
    const { component, calls } = setup({
      latestSourceReviews: () => of({ items: [task('awaiting_human')] }),
    });
    let respond!: (value: boolean) => void;
    TestBed.inject(ConfirmService).ask = () =>
      new Promise<boolean>((resolve) => (respond = resolve));
    const pending = component.judgeReview(candidate(1), 'agree');
    await component.judgeReview(candidate(1), 'disagree');
    expect(calls.resolve).toEqual([]);
    respond(false);
    await pending;
    TestBed.inject(ConfirmService).ask = () => Promise.resolve(true);
    await component.judgeReview(candidate(1), 'disagree');
    expect(calls.resolve).toEqual(['disagree']);
  });

  it.each([
    ['agree', 'accepted', true],
    ['agree', 'rejected', false],
    ['agree', 'overridden', false],
    ['disagree', 'accepted', true],
    ['disagree', 'rejected', false],
  ] as const)(
    'refreshes recent admissions only when %s returns %s',
    async (assessment, status, refresh) => {
      let reads = 0;
      const { component, fixture } = setup({
        recentAdmissions: () => {
          reads++;
          return of({ items: [], limit: 10 });
        },
        latestSourceReviews: () => of({ items: [task('awaiting_human')] }),
        judgeSourceReview: () => of(task(status)),
      });
      expect(reads).toBe(1);
      await component.judgeReview(candidate(1), assessment);
      fixture.detectChanges();
      expect(reads).toBe(refresh ? 2 : 1);
    },
  );

  it('refreshes recent admissions once for a mixed batch with multiple accepted results', async () => {
    let reads = 0;
    const reviews = [1, 2, 3].map((i) => ({
      ...task('awaiting_human'),
      id: `r${i}`,
      candidate_id: `cand-${i}`,
    }));
    const { component, fixture } = setup({
      recentAdmissions: () => {
        reads++;
        return of({ items: [], limit: 10 });
      },
      listCandidates: () => of({ items: [1, 2, 3].map(candidate), total: 3 }),
      latestSourceReviews: () => of({ items: reviews }),
      judgeSourceReviews: () =>
        of({
          items: [
            ...reviews.slice(0, 2).map((review) => ({
              candidate_id: review.candidate_id,
              review_id: review.id,
              ok: true,
              review: { ...review, status: 'accepted' },
            })),
            {
              candidate_id: 'cand-3',
              review_id: 'r3',
              ok: false,
              error: { status_code: 409, detail: 'changed' },
            },
          ],
          succeeded: 2,
          failed: 1,
        }),
    });
    component.toggleGroup(component.candidates(), true);
    await component.batchJudge('agree');
    fixture.detectChanges();
    expect(reads).toBe(2);
  });

  it('keeps the candidate queue usable when recent admissions fails and refreshes after a manual admission', () => {
    let reads = 0;
    const { component, fixture } = setup({
      recentAdmissions: () => {
        reads++;
        return throwError(() => new Error('unavailable'));
      },
      approveCandidate: () => of({ id: 'feed-1', title: '來源' }),
    });
    expect(component.candidates()).toHaveLength(1);
    expect(fixture.nativeElement.textContent).toContain('近期收錄暫時無法讀取');
    component.approve(candidate(1));
    fixture.detectChanges();
    expect(reads).toBe(2);
  });

  it.each(['approve', 'hold', 'reject'] as const)(
    'refreshes recent admissions once only for successful manual batch %s',
    async (action) => {
      let reads = 0;
      const { component, fixture } = setup({
        recentAdmissions: () => {
          reads++;
          return of({ items: [], limit: 10 });
        },
        listCandidates: () => of({ items: [candidate(1), candidate(2)], total: 2 }),
        approveCandidate: () => of({ id: 'feed-1', title: '來源' }),
        holdCandidate: () => of(candidate(1)),
        rejectCandidate: () => of(candidate(1)),
      });
      component.toggleGroup(component.candidates(), true);
      await component.bulk(action);
      fixture.detectChanges();
      expect(reads).toBe(action === 'approve' ? 2 : 1);
    },
  );

  it('retains the original AI result and human agreement on held sources, allowing a later manual adjustment', () => {
    const held = { ...candidate(1), status: 'held', manual_override: 'hold' } as FeedCandidate;
    const review = {
      ...task('overridden'),
      manual_override: 'hold',
      result: task('deferred').result,
      human_review: {
        assessment: 'agree',
        ai_decision: 'abstain',
        decision: 'defer',
        decided_at: '2026-10-16T09:00:00Z',
      },
    } as SourceReview;
    const { component, fixture } = setup({
      listCandidates: () => of({ items: [held], total: 1 }),
      latestSourceReviews: () => of({ items: [review] }),
    });
    expect(component.canJudge(held)).toBe(false);
    expect(component.canManual(held)).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('人工同意 AI → 保留');
    expect(fixture.nativeElement.textContent).toContain('原始 AI 結果');
    expect(fixture.nativeElement.textContent).toContain('調整人工決定');
    expect(fixture.nativeElement.textContent).toContain('改為收錄');
    expect(fixture.nativeElement.querySelector('.decision-actions')).toBeNull();
  });
});

describe('AdminCandidates manual decision conflicts', () => {
  it.each(['hold', 'reject'] as const)(
    'reloads an already-imported candidate after %s conflict without reporting success',
    async (action) => {
      let reads = 0;
      const notices: string[] = [];
      const conflict = new HttpErrorResponse({ status: 409 });
      TestBed.configureTestingModule({
        imports: [AdminCandidates],
        providers: [
          {
            provide: AdminService,
            useValue: {
              reviewQueue: () => of(null),
              catalogCategories: () => of([]),
              listCandidates: () =>
                of({
                  items: ++reads === 1 ? [candidate(1)] : [],
                  total: reads === 1 ? 1 : 0,
                  page: 1,
                  page_size: 20,
                }),
              recentAdmissions: () => of({ items: [], limit: 10 }),
              latestSourceReviews: () => of({ items: [] }),
              holdCandidate: () => throwError(() => conflict),
              rejectCandidate: () => throwError(() => conflict),
            },
          },
          {
            provide: ToastService,
            useValue: {
              info: (text: string) => notices.push(text),
              success: (text: string) => notices.push(text),
            },
          },
          { provide: ConfirmService, useValue: { ask: () => Promise.resolve(true) } },
        ],
      });
      const fixture = TestBed.createComponent(AdminCandidates);
      fixture.detectChanges();
      const component = fixture.componentInstance as unknown as {
        hold: (c: FeedCandidate) => void;
        reject: (c: FeedCandidate) => Promise<void>;
        candidates: () => FeedCandidate[];
      };
      await component[action](candidate(1));
      expect(reads).toBe(2);
      expect(component.candidates()).toEqual([]);
      expect(notices).toEqual([]);
    },
  );

  it('shows each tab with its total and keeps the AI metrics folded under the reason', async () => {
    const review = {
      id: 'review-1',
      candidate_id: 'candidate-1',
      engine: 'jev',
      model: 'jev-1.13.0',
      status: 'awaiting_human',
      result: {
        decision: 'accept',
        confidence: 0.95,
        rationale: '內容具資訊價值',
        reason_codes: ['informative'],
        dimensions: { quality: 0.9, spam_probability: 0.01, relevance: 0.8 },
      },
      created_at: '2026-12-23T00:00:00Z',
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [AdminCandidates],
      providers: [
        provideRouter([]),
        {
          provide: AdminService,
          useValue: {
            reviewQueue: () => of({ pending: 44, awaiting: 3, held: 5 }),
            catalogCategories: () => of([]),
            listCandidates: () => of({ items: [candidate(1)], total: 1, page: 1, page_size: 20 }),
            latestSourceReviews: () => of({ items: [{ ...review, candidate_id: candidate(1).id }] }),
            recentAdmissions: () => of({ items: [], limit: 10 }),
          },
        },
        { provide: ConfirmService, useValue: { ask: () => Promise.resolve(true) } },
        { provide: ToastService, useValue: { info: () => {}, warning: () => {}, success: () => {} } },
      ],
    });
    const fixture = TestBed.createComponent(AdminCandidates);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const tabs = Array.from(element.querySelectorAll('.status-tabs button')).map((b) =>
      b.textContent?.trim(),
    );
    expect(tabs).toEqual(['待審核（44）', '待複審（3）', '已保留（5）']);
    const details = element.querySelector('details.review-details') as HTMLDetailsElement;
    expect(details).not.toBeNull();
    expect(details.open).toBe(false);
    expect(details.querySelector('.metrics')).not.toBeNull();
    expect(element.querySelector('.rationale')?.textContent).toContain('內容具資訊價值');
    expect(element.querySelector('.rationale')?.closest('details')).toBeNull();
  });
});
