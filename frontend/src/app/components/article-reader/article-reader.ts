import { DatePipe, Location } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  WritableSignal,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ArticleService } from '../../services/article';
import { MeService } from '../../services/me';
import { AuthService } from '../../services/auth';
import { Article, BookmarkType } from '../../models';
import { ObIcon } from '../../ui/icon/icon';
import { ObLoading, ObError } from '../../ui/state/state';
import { looksLikeHtml } from '../../shared/html';
import { ToastService } from '../../ui/toast/toast';

/**
 * Full-text reader.
 *
 * Structure weight drops to ~4 here against 7 everywhere else: no offset shadow on
 * the column, hairlines instead of 2px rules, monospace confined to the metadata
 * line. Long-form Traditional Chinese wants air and a quiet frame; brutalist
 * structure around a wall of text just fights the text.
 */
@Component({
  selector: 'app-article-reader',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, DatePipe, ObIcon, ObLoading, ObError],
  templateUrl: './article-reader.html',
  styleUrl: './article-reader.scss',
})
export class ArticleReader implements OnInit {
  private route = inject(ActivatedRoute);
  private articleService = inject(ArticleService);
  private me = inject(MeService);
  protected auth = inject(AuthService);
  private toast = inject(ToastService);
  private location = inject(Location);

  /**
   * Whether this page was reached by navigating inside the app. Angular stamps
   * every history entry it creates with a navigationId; the entry a reader
   * lands on from outside (a shared link, a new tab) is id 1. Readers arrive
   * from the reading stream, search, bookmarks or the digest far more often
   * than from the source page, and returning to the source page threw away
   * where they were.
   */
  readonly canGoBack = ((this.location.getState() as { navigationId?: number } | null)?.navigationId ?? 1) > 1;

  article = signal<Article | null>(null);
  loading = signal(true);
  error = signal('');
  favorited = signal(false);
  readLater = signal(false);

  /**
   * Whether the summary fallback has to be rendered as HTML rather than text.
   *
   * The parser now stores plain text in `summary`, but rows written before that
   * still hold the publisher's markup, and an article that has scrolled out of
   * its feed's window never gets re-upserted. Checked rather than always using
   * [innerHTML]: a genuinely plain summary containing "if x < 3" would have the
   * rest of the sentence swallowed as a tag.
   */
  summaryIsHtml = computed(() => looksLikeHtml(this.article()?.summary));

  /** Bookmark types the reader has toggled — see applyBookmarkState. */
  private touched = new Set<BookmarkType>();

  /** Bookmark types with a write still in flight — see toggle. */
  private pending = new Set<BookmarkType>();

  /** Article id the signed-in extras have already been run for. */
  private syncedFor: string | null = null;

  constructor() {
    // Reactive rather than sampled once inside the article callback.
    //
    // AuthService restores the persisted Supabase session asynchronously, and the
    // article itself is a public request that can easily win that race. Checking
    // `session()` once at article-load time therefore saw null on a direct visit,
    // and nothing re-ran when the session arrived a moment later: the bookmark
    // buttons appeared with both states reading "off" even for a saved article,
    // and the read receipt was never sent.
    //
    // As an effect it fires whenever *both* are available, in either order — and
    // also covers signing in while the article is already open.
    effect(() => {
      const session = this.auth.session();
      const article = this.article();
      if (!session || !article || this.syncedFor === article.id) return;

      this.syncedFor = article.id;
      this.me.markRead(article.id).subscribe({ error: () => undefined });
      this.loadBookmarkState(article.id);
    });
  }

  /**
   * The link still points at the source page, so opening it in a new tab or a
   * direct visit with no history behaves as before. A plain click with
   * in-app history goes back instead, which restores the previous list and
   * its scroll position.
   */
  back(event: MouseEvent): void {
    if (!this.canGoBack || event.button !== 0) return;
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    this.location.back();
  }

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    const id = this.route.snapshot.paramMap.get('id') ?? '';
    this.loading.set(true);
    this.error.set('');
    // A retry re-reads the real state, so previous intent no longer wins.
    this.touched.clear();

    this.articleService.getArticle(id).subscribe({
      next: (a) => {
        this.article.set(a);
        this.loading.set(false);
        // The signed-in extras (read receipt, bookmark state) are driven by the
        // effect in the constructor, which waits for the session too.
      },
      error: () => {
        this.error.set('無法載入文章。');
        this.loading.set(false);
      },
    });
  }

  /**
   * Reads back which bookmarks this article already has.
   *
   * Without this both toggles always rendered as "off", so reopening a favourited
   * article showed an empty star and clicking it looked like it did nothing (the
   * write is an upsert, so the state never actually changed).
   *
   * One per-article lookup rather than both whole bookmark lists: the lists grow
   * with every saved article, and past the API's row cap an older bookmark read
   * back as missing.
   */
  private loadBookmarkState(articleId: string): void {
    this.me.bookmarkState(articleId).subscribe({
      next: (state) => {
        this.applyBookmarkState('favorite', state.favorite);
        this.applyBookmarkState('read_later', state.read_later);
      },
      error: () => undefined,
    });
  }

  /**
   * Applies a membership read, unless the reader has already toggled that type.
   *
   * The buttons are live as soon as the article renders, which is before this
   * read lands. Without the guard a click in that window races: the write
   * flips the signal, then the older read — which observed the state from
   * before the write — resolves and sets it back, leaving the UI disagreeing
   * with the server until a reload.
   *
   * Guarding the read is better than disabling the buttons: nothing has to be
   * greyed out, and the user's expressed intent always wins over a snapshot taken
   * before it.
   */
  private applyBookmarkState(type: BookmarkType, isMember: boolean): void {
    if (this.touched.has(type)) return;
    this.flagFor(type).set(isMember);
  }

  /**
   * Optimistic toggle with rollback. A second click while that type's write is
   * still in flight is ignored, so the request order can never disagree with
   * what the button shows.
   */
  toggle(type: BookmarkType): void {
    const a = this.article();
    if (!a || !this.auth.session() || this.pending.has(type)) return;

    // Recorded on intent, not on success — an in-flight read must lose to a click
    // that has already happened, whatever the write goes on to do.
    this.touched.add(type);
    this.pending.add(type);

    const flag = this.flagFor(type);
    const previous = flag();
    const next = !previous;
    flag.set(next);
    const request = next ? this.me.addBookmark(a.id, type) : this.me.removeBookmark(a.id, type);
    request.subscribe({
      next: () => this.pending.delete(type),
      error: () => {
        this.pending.delete(type);
        // Only roll back if this article is still the one on screen.
        if (this.article()?.id === a.id) flag.set(previous);
        const label = type === 'favorite' ? '收藏' : '稍後讀';
        this.toast.danger(next ? `無法加入${label}，請稍後再試。` : `無法移除${label}，請稍後再試。`);
      },
    });
  }

  private flagFor(type: BookmarkType): WritableSignal<boolean> {
    return type === 'favorite' ? this.favorited : this.readLater;
  }
}
