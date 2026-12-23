import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  OnInit,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { DOCUMENT, DatePipe } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { RecommendationService } from '../../services/recommendation';
import { SubscriptionService } from '../../services/subscription';
import { AuthService } from '../../services/auth';
import { Feed, FeedArticle, FeedFeedbackType, RecommendedFeed } from '../../models';
import { ArticleService } from '../../services/article';
import { apiMessage, isRateLimited, retryAfterSeconds } from '../../shared/http-errors';
import { ignoreShortcut } from '../../shared/shortcuts';
import { ObIcon } from '../../ui/icon/icon';
import { ObLoading, ObError, ObEmpty } from '../../ui/state/state';
import { ObPageHeader } from '../../ui/page-header/page-header';
import { ToastService } from '../../ui/toast/toast';
import { PlainTextPipe } from '../../shared/plain-text';
import { LanguageNamePipe } from '../../shared/language-name';
import { SubscriptionHealth, subscriptionHealth } from '../../shared/subscription-health';

/**
 * 猜你喜歡 — one card at a time: skip, like, or subscribe.
 *
 * GET /api/recommendations is rate limited to 20 requests per 60 seconds per IP,
 * and that bucket is shared by everyone behind the same NAT. Two changes here fall
 * straight out of that:
 *
 *  - The deck no longer refetches implicitly. next() used to call loadMore() the
 *    moment the 15th card was passed, so anyone clicking quickly burned the
 *    minute's quota in well under a minute and then hit 429s with no explanation.
 *    The deck is now 50 (the server's own maximum) and refilling is an explicit
 *    action.
 *
 *  - A 429 is handled rather than surfacing as "無法載入推薦". Retry-After is read
 *    off the response and counted down, so the reader knows it is a wait and not a
 *    breakage.
 */
interface LastAnswer {
  /** Deck position of the card answered. */
  index: number;
  feed: RecommendedFeed['feed'];
  /** The feed's signal before the answer, put back by 復原. */
  previous: FeedFeedbackType | null;
  label: string;
}

@Component({
  selector: 'app-recommendations',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, PlainTextPipe, LanguageNamePipe, RouterLink, ObIcon, ObLoading, ObError, ObEmpty, ObPageHeader],
  templateUrl: './recommendations.html',
  styleUrl: './recommendations.scss',
  host: { '(document:keydown)': 'onKeydown($event)' },
})
export class Recommendations implements OnInit, OnDestroy {
  private rec = inject(RecommendationService);
  private subs = inject(SubscriptionService);
  private auth = inject(AuthService);
  private router = inject(Router);
  private toast = inject(ToastService);
  private document = inject(DOCUMENT);
  private articles = inject(ArticleService);

  /** How many of a source's latest titles the card shows. */
  private static readonly PREVIEW_SIZE = 3;

  /** The server's own cap, so one fetch lasts as long as possible. */
  private static readonly DECK_SIZE = 50;

  feeds = signal<RecommendedFeed[]>([]);
  loading = signal(true);
  error = signal('');
  currentIndex = signal(0);
  cooldown = signal(0);

  private timer: ReturnType<typeof setInterval> | null = null;

  /**
   * The latest titles of each source shown so far, fetched for the card on
   * screen: a source's name and description rarely say as much as what it
   * actually published lately. `null` once a fetch failed, so the card simply
   * goes without them.
   */
  private previews = signal<ReadonlyMap<string, FeedArticle[] | null>>(new Map());
  private previewing = new Set<string>();

  constructor() {
    // The card on screen, and the one behind it, so the titles are already
    // there when the reader moves on instead of appearing a moment later.
    effect(() => {
      const index = this.currentIndex();
      const deck = this.feeds();
      for (const item of deck.slice(index, index + 2)) untracked(() => this.fetchPreview(item.feed.id));
    });
  }

  private fetchPreview(feedId: string): void {
    if (this.previewing.has(feedId)) return;
    this.previewing.add(feedId);
    this.articles.getArticles(feedId, null, Recommendations.PREVIEW_SIZE).subscribe({
      next: (page) => this.setPreview(feedId, page.items),
      error: () => this.setPreview(feedId, null),
    });
  }

  /** Same warning as the catalogue and 我的訂閱: a source failing to fetch,
   * or fetching nothing, before the reader subscribes to it. */
  healthOf(feed: Feed): SubscriptionHealth | null {
    return subscriptionHealth(feed);
  }

  previewFor(feedId: string): FeedArticle[] {
    return this.previews().get(feedId) ?? [];
  }

  private setPreview(feedId: string, items: FeedArticle[] | null): void {
    this.previews.update((map) => new Map(map).set(feedId, items));
  }

  get current(): RecommendedFeed | null {
    const list = this.feeds();
    const index = this.currentIndex();
    return index < list.length ? (list[index] ?? null) : null;
  }

  get likedCount(): number {
    return this.rec.liked().length;
  }

  get remaining(): number {
    return Math.max(0, this.feeds().length - this.currentIndex());
  }

  ngOnInit(): void {
    const saved = this.rec.restoreDeck();
    if (saved) {
      this.feeds.set(saved.feeds);
      this.currentIndex.set(saved.index);
      this.loading.set(false);
      return;
    }
    this.loadMore();
  }

  ngOnDestroy(): void {
    this.stopCooldown();
  }

  loadMore(): void {
    if (this.cooldown() > 0) return;

    this.loading.set(true);
    this.error.set('');
    this.rec.getRecommendations(Recommendations.DECK_SIZE).subscribe({
      next: (feeds) => {
        this.lastAction.set(null);
        this.feeds.set(feeds);
        this.currentIndex.set(0);
        this.loading.set(false);
        this.rec.rememberDeck(feeds, 0);
      },
      error: (e: unknown) => {
        this.loading.set(false);
        if (isRateLimited(e)) {
          this.startCooldown(retryAfterSeconds(e));
          return;
        }
        this.error.set('無法載入推薦，請稍後再試。');
      },
    });
  }

  /** The last card answered, so a mis-tap can be taken back (復原, `z`):
   * one step only, and only while that card is the one just left. */
  lastAction = signal<LastAnswer | null>(null);

  get canUndo(): boolean {
    const last = this.lastAction();
    return !!last && !this.loading() && this.cooldown() <= 0 && this.currentIndex() === last.index + 1;
  }

  private answered(item: RecommendedFeed, label: string, act: () => void): void {
    this.lastAction.set({ index: this.currentIndex(), feed: item.feed, previous: this.rec.feedbackOf(item.feed.id), label });
    act();
    this.next();
  }

  /** Back to the card just answered, with its feed's signal as it was before. */
  undo(): void {
    const last = this.lastAction();
    if (!last || !this.canUndo) return;
    this.rec.restore(last.feed.id, last.previous);
    this.lastAction.set(null);
    this.currentIndex.set(last.index);
    this.rec.rememberDeck(this.feeds(), last.index);
  }

  like(item: RecommendedFeed): void {
    this.answered(item, '喜歡', () => this.rec.like(item.feed.id));
  }

  /**
   * 不喜歡: an explicit negative, unlike 跳過 which only demotes the feed for
   * a while. The service and the server already took it; the card just never
   * offered it, so a feed the reader actively disliked could only be skipped
   * and kept its category and tags in good standing.
   */
  dislike(item: RecommendedFeed): void {
    this.answered(item, '不喜歡', () => this.rec.dislike(item.feed.id));
  }

  /** l 喜歡、d 不喜歡、x 跳過、o 看詳細 on the card on screen. */
  onKeydown(event: KeyboardEvent): void {
    if (ignoreShortcut(event, this.document)) return;
    if (event.key === 'z') {
      if (!this.canUndo) return;
      this.undo();
      event.preventDefault();
      return;
    }
    const item = this.loading() || this.cooldown() > 0 || this.error() ? null : this.current;
    if (!item) return;
    switch (event.key) {
      case 'l':
        this.like(item);
        break;
      case 'd':
        this.dislike(item);
        break;
      case 'x':
        this.skip(item);
        break;
      case 'o':
        void this.router.navigate(['/feeds', item.feed.id]);
        break;
      default:
        return;
    }
    event.preventDefault();
  }

  skip(item: RecommendedFeed): void {
    this.answered(item, '跳過', () => this.rec.skip(item.feed.id));
  }

  isSubscribed(feedId: string): boolean {
    return this.subs.isSubscribed(feedId);
  }

  isSubscribePending(feedId: string): boolean {
    return this.subs.isPending(feedId);
  }

  /**
   * A third, distinct action from 喜歡/跳過: subscribing is a stronger signal
   * than liking — `_load_signals` (backend/routers/recommendations.py) weighs
   * a subscription at its own, stronger tier independently of persisted
   * liked/disliked/skipped feedback. There is no separate "subscribed"
   * feedback_type (`user_feed_feedback`'s CHECK constraint only allows
   * liked/disliked/skipped), so this also records the feed as liked — that
   * way a subscribe still contributes its category/tags/language to scoring
   * even before the subscription itself is read back on some future call.
   *
   * Recording "liked" and advancing the deck both wait for the subscribe
   * request to actually succeed, rather than firing immediately the way
   * like()/skip() do (those cannot fail locally — the persist call is
   * best-effort and never blocks the UI). `liked` excludes the feed from
   * every future deck (RecommendationService.getRecommendations) — doing
   * that on an optimistic call that then fails would strand an unsubscribed
   * feed outside all future decks with no way back short of clearing
   * storage.
   */
  subscribe(item: RecommendedFeed): void {
    const feed = item.feed;
    if (!this.auth.session()) {
      void this.router.navigate(['/login'], {
        queryParams: { redirect: '/recommendations', subscribeFeed: feed.id },
      });
      return;
    }
    // Captured by reference, not just the feed id: loadMore() always sets a
    // brand-new array, even when the freshly fetched deck happens to
    // resurface a feed with the same id at the same index (the subscribe
    // below hasn't landed yet, so the server has no reason to exclude it).
    // Comparing only `feed.id` in the callback would then match the new,
    // unrelated card and consume it.
    const deck = this.feeds();
    this.subs.subscribe(
      feed.id,
      (err) => this.toast.danger(apiMessage(err, '訂閱失敗')),
      () => {
        this.rec.like(feed.id);
        // Only advances if the reader is still on the same deck and the same
        // card they subscribed from. 跳過/喜歡 stay clickable while a
        // subscribe is in flight (only the 訂閱 button itself is disabled on
        // `isSubscribePending`), so the deck can already have moved on — or
        // been entirely replaced by loadMore() — by the time this lands.
        // Advancing then would consume whatever card is now on screen
        // without it ever having been looked at, and `next()` only moves
        // forward, so that recommendation is gone for this batch.
        if (this.feeds() === deck && this.current?.feed.id === feed.id) this.next();
      },
    );
  }

  /**
   * Advances only. Running off the end shows the empty state and its refill
   * button rather than silently firing another request.
   */
  next(): void {
    this.currentIndex.update((index) => index + 1);
    this.rec.rememberDeck(this.feeds(), this.currentIndex());
  }

  private startCooldown(seconds: number): void {
    this.stopCooldown();
    this.cooldown.set(seconds);
    this.timer = setInterval(() => {
      this.cooldown.update((n) => n - 1);
      if (this.cooldown() <= 0) this.stopCooldown();
    }, 1000);
  }

  private stopCooldown(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.cooldown.set(0);
  }
}
