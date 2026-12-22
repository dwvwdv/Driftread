import { DatePipe, DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { OfflineReadingService } from '../../offline/offline-reading';
import { OfflineKind } from '../../offline/offline-store';
import { ObIcon } from '../../ui/icon/icon';
import { ObEmpty, ObLoading } from '../../ui/state/state';
import { ToastService } from '../../ui/toast/toast';
import { toggleOffline } from '../../offline/offline-toggle';
import { ObContentLinks } from '../../shared/content-links';
import { ArticleBodyPipe } from '../../shared/lazy-images';
import { ReaderTextSizeService } from '../../services/reader-text-size';
import { TextSize } from '../text-size/text-size';
import { ignoreShortcut } from '../../shared/shortcuts';

/**
 * /me/offline/:id — one cached article. The /me/sync snapshot carries the
 * summary only (never the body), so this renders that summary through
 * [innerHTML] (Angular's sanitizer; never bypassSecurityTrustHtml) and links
 * to the full online reader and the original page.
 */
@Component({
  selector: 'app-offline-article',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, RouterLink, ObIcon, ObEmpty, ObLoading, ObContentLinks, ArticleBodyPipe, TextSize],
  templateUrl: './offline-article.html',
  styleUrl: './offline-article.scss',
  host: { '(document:keydown)': 'onKeydown($event)' },
})
export class OfflineArticle {
  protected offline = inject(OfflineReadingService);
  private toast = inject(ToastService);
  protected textSize = inject(ReaderTextSizeService);

  private readonly id = toSignal(
    inject(ActivatedRoute).paramMap.pipe(map((params) => params.get('id') ?? '')),
    { initialValue: '' },
  );

  protected view = computed(
    () => this.offline.items().find((v) => v.article.id === this.id()) ?? null,
  );

  private router = inject(Router);
  private document = inject(DOCUMENT);

  /** Neighbours in the cached list, in the order 離線閱讀 shows it, so a reader
   * without a connection can go on to the next summary without going back. */
  private index = computed(() => this.offline.items().findIndex((v) => v.article.id === this.id()));
  protected prev = computed(() => {
    const i = this.index();
    return i > 0 ? this.offline.items()[i - 1] : null;
  });
  protected next = computed(() => {
    const i = this.index();
    const items = this.offline.items();
    return i >= 0 && i < items.length - 1 ? items[i + 1] : null;
  });

  /** Replaces the history entry, so 返回 still leads back to the list. */
  protected goTo(articleId: string): void {
    void this.router.navigate(['/me/offline', articleId], { replaceUrl: true });
  }

  onKeydown(event: KeyboardEvent): void {
    if (event.key !== 'j' && event.key !== 'k' && event.key !== 'u') return;
    if (ignoreShortcut(event, this.document)) return;
    if (event.key === 'u') {
      // Back to 離線閱讀, as the 返回 link does.
      event.preventDefault();
      void this.router.navigate(['/me/offline']);
      return;
    }
    const target = event.key === 'j' ? this.next() : this.prev();
    if (!target) return;
    event.preventDefault();
    this.goTo(target.article.id);
  }

  protected toggle(kind: OfflineKind): Promise<void> {
    const view = this.view();
    return view ? toggleOffline(this.offline, this.toast, view, kind) : Promise.resolve();
  }
}
