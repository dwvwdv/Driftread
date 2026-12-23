import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, ParamMap, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { FeedService, FeedSort } from '../../services/feed';
import { SubscriptionService } from '../../services/subscription';
import { AuthService } from '../../services/auth';
import { Feed, PaginatedFeeds } from '../../models';
import { apiMessage } from '../../shared/http-errors';
import { ObIcon } from '../../ui/icon/icon';
import { ObLoading, ObError, ObEmpty } from '../../ui/state/state';
import { ObPageHeader } from '../../ui/page-header/page-header';
import { ObPaginator } from '../../ui/paginator/paginator';
import { ToastService } from '../../ui/toast/toast';
import { PlainTextPipe } from '../../shared/plain-text';
import { LanguageNamePipe } from '../../shared/language-name';
import { subscriptionHealth } from '../../shared/subscription-health';

/** The feed catalogue. */
@Component({
  selector: 'app-feed-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DatePipe,
    PlainTextPipe,
    LanguageNamePipe,
    RouterLink,
    FormsModule,
    ObIcon,
    ObLoading,
    ObError,
    ObEmpty,
    ObPageHeader,
    ObPaginator,
  ],
  templateUrl: './feed-list.html',
  styleUrl: './feed-list.scss',
})
export class FeedList implements OnInit {
  private feedService = inject(FeedService);
  private router = inject(Router);
  private subs = inject(SubscriptionService);
  protected auth = inject(AuthService);
  private toast = inject(ToastService);
  private route = inject(ActivatedRoute);
  private destroyRef = inject(DestroyRef);

  /** Bumped per load: a slower response for older filters can't overwrite
   * the newer one's page (typing a search, then changing the category). */
  private generation = 0;
  private static readonly PAGE_SIZES = [10, 20, 50];
  private static readonly SORTS: readonly FeedSort[] = ['newest', 'articles', 'updated', 'title'];

  feeds = signal<Feed[]>([]);
  /** Sources failing to fetch, or fetching nothing, get a warning chip so a
   * reader doesn't subscribe to one blind. Archived sources aren't listed. */
  health = computed(() => new Map(this.feeds().map((f) => [f.id, subscriptionHealth(f)])));
  total = signal(0);
  loading = signal(false);
  error = signal('');

  page = signal(1);
  pageSize = signal(20);
  search = '';
  category = '';
  language = '';
  tag = '';
  /** Not a filter: 清除條件 leaves it, and it doesn't count towards hasFilters. */
  sort: FeedSort = 'newest';
  categories = signal<string[]>([]);
  languages = signal<string[]>([]);

  ngOnInit(): void {
    this.loadCategories();
    this.loadLanguages();
    // Filters, order and page live in the URL (?q=&category=&language=&tag=&sort=&page=&size=)
    // so coming back from a feed restores the same catalogue page. The first
    // emission (synchronous) always loads; later ones only when the URL says
    // something different from the page, e.g. the nav link to a bare "/".
    let first = true;
    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        const changed = this.applyParams(params);
        if (first || changed) this.loadFeeds();
        first = false;
      });
  }

  private applyParams(params: ParamMap): boolean {
    const page = Number(params.get('page'));
    const size = Number(params.get('size'));
    const next = {
      search: (params.get('q') ?? '').slice(0, 200),
      category: params.get('category') ?? '',
      language: params.get('language') ?? '',
      tag: params.get('tag') ?? '',
      sort: FeedList.SORTS.includes(params.get('sort') as FeedSort) ? (params.get('sort') as FeedSort) : 'newest',
      page: Number.isInteger(page) && page >= 1 ? page : 1,
      size: FeedList.PAGE_SIZES.includes(size) ? size : 20,
    };
    const changed =
      next.search !== this.search ||
      next.category !== this.category ||
      next.language !== this.language ||
      next.tag !== this.tag ||
      next.sort !== this.sort ||
      next.page !== this.page() ||
      next.size !== this.pageSize();
    this.search = next.search;
    this.category = next.category;
    this.language = next.language;
    this.tag = next.tag;
    this.sort = next.sort;
    this.page.set(next.page);
    this.pageSize.set(next.size);
    return changed;
  }

  /** Replaces the entry: paging and filtering are not places to go back to. */
  private syncUrl(): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        q: this.search || null,
        category: this.category || null,
        language: this.language || null,
        tag: this.tag || null,
        sort: this.sort !== 'newest' ? this.sort : null,
        page: this.page() > 1 ? this.page() : null,
        size: this.pageSize() !== 20 ? this.pageSize() : null,
      },
      replaceUrl: true,
    });
  }

  loadCategories(): void {
    this.feedService.getCategories().subscribe({
      next: (c) => this.categories.set(c),
      // A missing category list degrades the filter to "全部" but leaves the
      // catalogue itself perfectly usable, so it does not surface as a page error.
      error: () => this.categories.set([]),
    });
  }

  loadLanguages(): void {
    this.feedService.getLanguages().subscribe({
      next: (l) => this.languages.set(l),
      // Same degrade-to-"全部" reasoning as loadCategories above.
      error: () => this.languages.set([]),
    });
  }

  loadFeeds(): void {
    const generation = ++this.generation;
    this.loading.set(true);
    this.error.set('');
    this.feedService
      .getFeeds(
        this.page(),
        this.pageSize(),
        this.category || undefined,
        this.language || undefined,
        this.tag || undefined,
        this.search || undefined,
        this.sort,
      )
      .subscribe({
        next: (res: PaginatedFeeds) => {
          if (generation !== this.generation) return;
          this.feeds.set(res.items);
          this.total.set(res.total);
          this.loading.set(false);
        },
        error: () => {
          if (generation !== this.generation) return;
          this.error.set('載入失敗，請稍後再試。');
          this.loading.set(false);
        },
      });
  }

  onSearch(): void {
    this.page.set(1);
    this.loadFeeds();
    this.syncUrl();
  }

  onPage(page: number): void {
    this.page.set(page);
    this.loadFeeds();
    this.syncUrl();
  }

  onPageSize(size: number): void {
    this.pageSize.set(size);
    this.page.set(1);
    this.loadFeeds();
    this.syncUrl();
  }

  clearFilters(): void {
    this.search = '';
    this.category = '';
    this.language = '';
    this.tag = '';
    this.onSearch();
  }

  get hasFilters(): boolean {
    return Boolean(this.search || this.category || this.language || this.tag);
  }

  /** A tag chip on a card narrows the catalogue to that tag, same as picking
   * a category from the select — clicking the same tag again clears it. */
  filterByTag(tag: string): void {
    this.tag = this.tag === tag ? '' : tag;
    this.onSearch();
  }

  isSubscribed(feedId: string): boolean {
    return this.subs.isSubscribed(feedId);
  }

  isSubscribePending(feedId: string): boolean {
    return this.subs.isPending(feedId);
  }

  /** Same not-signed-in redirect as FeedDetail.toggleSubscribe — see there. */
  quickSubscribe(feed: Feed): void {
    if (!this.auth.session()) {
      void this.router.navigate(['/login'], {
        // Back to this exact catalogue page after signing in.
        queryParams: { redirect: this.router.url || '/', subscribeFeed: feed.id },
      });
      return;
    }
    this.subs.subscribe(feed.id, (err) => this.toast.danger(apiMessage(err, '訂閱失敗')));
  }
}
