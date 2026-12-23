import { A11yModule } from '@angular/cdk/a11y';
import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, ElementRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { ignoreShortcut } from '../../shared/shortcuts';
import { OfflineReadingService } from '../../offline/offline-reading';
import { ReadingProgressService } from '../../services/reading-progress';
import { RecentSearches } from '../../services/recent-searches';
import { AuthService } from '../../services/auth';
import { ManageSessionService } from '../../services/manage-session';
import { ReadingStreamService } from '../../services/reading-stream';
import { ObCallout } from '../../ui/callout/callout';
import { ObIcon } from '../../ui/icon/icon';
import { ObThemeToggle } from '../../ui/theme-toggle/theme-toggle';

/**
 * Shell for everything a reader sees.
 *
 * Replaces the old single app-wide shell (one toolbar plus a 1200px <main>) that
 * the admin console also rendered inside. The two are now structurally separate:
 * this layout knows nothing about /admin and, notably, no longer carries a 後台
 * link — that link used to sit in the public toolbar for every visitor, signed in
 * or not, advertising an operator console to the whole internet.
 *
 * The old bar also just overflowed on narrow screens: seven items, no collapse.
 * Fixed structurally rather than by shrinking type — three primary destinations
 * stay inline, personal items move into an account menu, and below 900px the
 * whole thing folds into a focus-trapped drawer.
 */
@Component({
  selector: 'app-public-layout',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [A11yModule, RouterOutlet, RouterLink, RouterLinkActive, ObCallout, ObIcon, ObThemeToggle],
  templateUrl: './public-layout.html',
  styleUrl: './public-layout.scss',
  host: { '(document:keydown)': 'onKeydown($event)' },
})
export class PublicLayout {
  protected auth = inject(AuthService);
  // Injected here (not just inside the reading-stream page) so the account
  // menu's unread badge populates as soon as a signed-in reader lands
  // anywhere in the app, not only after they first visit /me/stream —
  // ReadingStreamService is a root singleton, so this and the stream page
  // share the same counts rather than each fetching their own.
  protected stream = inject(ReadingStreamService);
  // Root singleton constructed here so its identity effect runs on every public
  // page: it drops the previous account's offline cache and queue on an
  // account switch, replays queued operations on reconnect, and feeds the
  // online/offline status in the footer. Lives in this lazy chunk, not the
  // initial bundle.
  protected offline = inject(OfflineReadingService);
  private progress = inject(ReadingProgressService);
  private recentSearches = inject(RecentSearches);
  private router = inject(Router);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);

  private manage = inject(ManageSessionService);

  protected drawerOpen = signal(false);
  protected accountOpen = signal(false);
  /** The signed-in account may enter the console: the menus offer 後台. */
  protected isAdmin = signal(false);
  private accessFor: string | null = null;
  /** The current URL, kept so the two-step banner can send the reader back here. */
  protected currentUrl = signal('/');
  /** The login page asks for the code itself, so the banner stays off there. */
  protected onLogin = computed(() => this.currentUrl().split(/[?#]/)[0] === '/login');

  constructor() {
    // Ask once per account, after any owed two-step code is in. The server
    // still checks everything when the console is entered; this only decides
    // whether to show the link.
    effect(() => {
      const user = this.auth.session()?.user?.id ?? null;
      const ready = user !== null && !this.auth.mfaRequired();
      if (!ready) {
        this.accessFor = null;
        this.isAdmin.set(false);
        return;
      }
      if (user === this.accessFor) return;
      this.accessFor = user;
      void this.manage.access().then((allowed) => {
        if (this.accessFor === user) this.isAdmin.set(allowed);
      });
    });
    // Navigating with the drawer or account menu open should close it — otherwise
    // the panel stays over the page the reader just asked for.
    this.router.events
      .pipe(
        filter((e) => e instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe((event) => {
        this.drawerOpen.set(false);
        this.accountOpen.set(false);
        this.currentUrl.set((event as NavigationEnd).urlAfterRedirects);
        this.focusMainOnNewPage((event as NavigationEnd).urlAfterRedirects);
      });
  }

  private document = inject(DOCUMENT);

  /**
   * `/` jumps to search from any page, the way most reading sites do. On the
   * search page itself it only focuses the box; elsewhere it opens /search,
   * which focuses its own box once rendered (see Search's `focusQuery`).
   */
  onKeydown(event: KeyboardEvent): void {
    if (event.key !== '/' || ignoreShortcut(event, this.document)) return;
    event.preventDefault();
    const input = this.document.querySelector<HTMLInputElement>('input[name="q"][type="search"]');
    if (input) {
      input.focus();
      input.select();
      return;
    }
    void this.router.navigate(['/search'], { state: { focusQuery: true } });
  }

  /** Path of the page last shown, without query or fragment; null before the first. */
  private lastPath: string | null = null;

  /**
   * A client-side navigation leaves keyboard focus on the link that was
   * pressed, which is usually gone with the old page, and screen readers hear
   * nothing. Moving focus to <main> (already tabindex=-1 for the skip link)
   * puts the next Tab and the reading cursor at the new page's content.
   *
   * Not on the first page (focus belongs to the browser there), and not when
   * only the query changes: filters and search terms live in the URL, and
   * changing one must leave focus on the control that changed it.
   * preventScroll keeps the scroll position the router restores on Back.
   */
  private focusMainOnNewPage(url: string): void {
    const path = url.split(/[?#]/)[0];
    const previous = this.lastPath;
    this.lastPath = path;
    if (previous === null || previous === path) return;
    this.host.nativeElement.querySelector<HTMLElement>('main#main')?.focus({ preventScroll: true });
  }

  protected toggleDrawer(): void {
    this.drawerOpen.update((open) => !open);
  }

  protected closeDrawer(): void {
    this.drawerOpen.set(false);
  }

  protected toggleAccount(): void {
    if (this.accountOpen()) {
      this.closeAccount(false);
      return;
    }

    this.accountOpen.set(true);
    queueMicrotask(() => {
      this.host.nativeElement
        .querySelector<HTMLElement>('#account-menu [role="menuitem"]')
        ?.focus();
    });
  }

  /** Dismisses the account menu, optionally restoring focus to its trigger. */
  protected closeAccount(restoreFocus = true): void {
    if (!this.accountOpen()) return;
    this.accountOpen.set(false);
    if (restoreFocus) {
      queueMicrotask(() => {
        this.host.nativeElement.querySelector<HTMLButtonElement>('.account-trigger')?.focus();
      });
    }
  }

  protected onDrawerKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') this.closeDrawer();
  }

  /**
   * Escape inside the account popover.
   *
   * Separate from onDrawerKeydown: that only closes the drawer, so reusing it here
   * left the menu open with focus still inside it.
   *
   * Focus goes back to the trigger, otherwise dismissing the menu drops the
   * keyboard user at the top of the document.
   */
  protected onAccountKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    this.closeAccount();
  }

  async signOut(): Promise<void> {
    // Clear the private offline cache first: signOut() keeps the session when
    // it cannot reach Supabase (offline), but the user asked to leave. The
    // places kept in half-read articles are the same kind of trace.
    const owner = this.auth.session()?.user?.id;
    if (owner) this.progress.forget(owner);
    this.recentSearches.clear();
    await this.offline.clearAll();
    await this.auth.signOut();
    // Still signed in (sign-out failed): give the reader back to that user.
    this.offline.reclaim();
    this.accountOpen.set(false);
    void this.router.navigateByUrl('/');
  }
}
