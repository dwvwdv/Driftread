import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Component } from '@angular/core';
import { provideRouter, Router } from '@angular/router';
import { OfflineReadingService } from '../../offline/offline-reading';
import { AuthService } from '../../services/auth';
import { ManageSessionService } from '../../services/manage-session';
import { ReadingProgressService } from '../../services/reading-progress';
import { RecentSearches } from '../../services/recent-searches';
import { ReadingStreamService } from '../../services/reading-stream';
import { PublicLayout } from './public-layout';

describe('PublicLayout offline integration', () => {
  function setup(isAdmin = false) {
    const calls: string[] = [];
    const offline = {
      online: signal(true),
      mode: signal('session'),
      pendingCount: signal(0),
      clearAll: vi.fn(async () => void calls.push('clearAll')),
      reclaim: vi.fn(() => void calls.push('reclaim')),
    };
    const auth = {
      session: signal({ user: { id: 'user-a', email: 'a@example.com' } }),
      userEmail: 'a@example.com',
      mfaRequired: signal(false),
      signOut: vi.fn(async () => void calls.push('signOut')),
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [PublicLayout],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: auth },
        { provide: ManageSessionService, useValue: { access: async () => isAdmin } },
        { provide: OfflineReadingService, useValue: offline },
        { provide: ReadingStreamService, useValue: { totalUnread: signal(0) } },
        { provide: ReadingProgressService, useValue: { forget: (owner: string) => void calls.push(`forget:${owner}`) } },
        { provide: RecentSearches, useValue: { clear: () => void calls.push('clearSearches') } },
      ],
    });
    const fixture = TestBed.createComponent(PublicLayout);
    fixture.detectChanges();
    return { fixture, offline, calls, auth, el: fixture.nativeElement as HTMLElement };
  }

  it('clears the private offline cache and reading places before signing out', async () => {
    const { fixture, calls } = setup();
    await fixture.componentInstance.signOut();
    // reclaim() hands the reader back only if signOut() kept the session.
    expect(calls).toEqual(['forget:user-a', 'clearSearches', 'clearAll', 'signOut', 'reclaim']);
  });

  it('shows ONLINE/OFFLINE and the pending queue in the status bar', () => {
    const { fixture, offline, el } = setup();
    expect(el.querySelector('footer')?.textContent).toContain('ONLINE');
    offline.online.set(false);
    offline.pendingCount.set(2);
    fixture.detectChanges();
    const footer = el.querySelector('footer')!;
    expect(footer.textContent).toContain('OFFLINE');
    expect(footer.textContent).toContain('2 項待同步');
    expect(footer.querySelector('a[href="/me/offline"]')).not.toBeNull();
  });

  it('says when the session still owes two-step verification and links to the code step', () => {
    const { fixture, auth, el } = setup();
    expect(el.querySelector('[data-mfa-banner]')).toBeNull();
    auth.mfaRequired.set(true);
    fixture.detectChanges();
    const banner = el.querySelector('[data-mfa-banner]')!;
    expect(banner.textContent).toContain('還沒有輸入驗證碼');
    expect(banner.querySelector('a')?.getAttribute('href')).toContain('/login');
  });

  it('offers the console only to accounts that may enter it', async () => {
    for (const isAdmin of [false, true]) {
      const { fixture, el } = setup(isAdmin);
      await Promise.resolve();
      await Promise.resolve();
      (el.querySelector('.account-trigger') as HTMLButtonElement).click();
      fixture.detectChanges();
      const link = el.querySelector('#account-menu a[href="/manage"]');
      expect(link === null).toBe(!isAdmin);
    }
  });

  it('links the account security page from the account menu', () => {
    const { fixture, el } = setup();
    (el.querySelector('.account-trigger') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('#account-menu a[href="/me/security"]')?.textContent).toContain('帳號安全');
  });
});

describe('PublicLayout focus on navigation', () => {
  async function setup() {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [PublicLayout],
      providers: [
        provideRouter([
          { path: 'a', component: BlankPage },
          { path: 'b', component: BlankPage },
        ]),
        { provide: AuthService, useValue: { session: signal(null), userEmail: null, mfaRequired: signal(false), signOut: vi.fn() } },
        { provide: ManageSessionService, useValue: { access: async () => false } },
        {
          provide: OfflineReadingService,
          useValue: { online: signal(true), mode: signal('session'), pendingCount: signal(0) },
        },
        { provide: ReadingStreamService, useValue: { totalUnread: signal(0) } },
      ],
    });
    const fixture = TestBed.createComponent(PublicLayout);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    const router = TestBed.inject(Router);
    const main = fixture.nativeElement.querySelector('main#main') as HTMLElement;
    return { fixture, router, main };
  }

  it('moves focus to the main content on a new page, not on the first one or a query change', async () => {
    const { fixture, router, main } = await setup();
    const button = document.createElement('button');
    document.body.appendChild(button);

    await router.navigateByUrl('/a');
    button.focus();
    expect(document.activeElement).toBe(button); // first page: left alone

    await router.navigateByUrl('/a?q=x');
    expect(document.activeElement).toBe(button); // same page, new query

    await router.navigateByUrl('/b');
    expect(document.activeElement).toBe(main);

    button.remove();
    fixture.nativeElement.remove();
  });
});

describe('PublicLayout current page in the nav', () => {
  it('marks the active nav link with aria-current="page"', async () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [PublicLayout],
      providers: [
        provideRouter([{ path: 'search', component: BlankPage }]),
        { provide: AuthService, useValue: { session: signal(null), userEmail: null, mfaRequired: signal(false), signOut: vi.fn() } },
        { provide: ManageSessionService, useValue: { access: async () => false } },
        {
          provide: OfflineReadingService,
          useValue: { online: signal(true), mode: signal('session'), pendingCount: signal(0) },
        },
        { provide: ReadingStreamService, useValue: { totalUnread: signal(0) } },
      ],
    });
    const fixture = TestBed.createComponent(PublicLayout);
    fixture.detectChanges();
    await TestBed.inject(Router).navigateByUrl('/search');
    fixture.detectChanges();
    const current = [...fixture.nativeElement.querySelectorAll('a[aria-current="page"]')] as HTMLAnchorElement[];
    expect(current.length).toBeGreaterThan(0);
    expect(current.every((a) => a.getAttribute('href') === '/search')).toBe(true);
  });
});

describe('PublicLayout / shortcut', () => {
  function setup() {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [PublicLayout],
      providers: [
        provideRouter([{ path: 'search', component: BlankPage }]),
        { provide: AuthService, useValue: { session: signal(null), userEmail: null, mfaRequired: signal(false), signOut: vi.fn() } },
        { provide: ManageSessionService, useValue: { access: async () => false } },
        {
          provide: OfflineReadingService,
          useValue: { online: signal(true), mode: signal('session'), pendingCount: signal(0) },
        },
        { provide: ReadingStreamService, useValue: { totalUnread: signal(0) } },
      ],
    });
    const fixture = TestBed.createComponent(PublicLayout);
    fixture.detectChanges();
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    return { layout: fixture.componentInstance, navigate };
  }

  it('opens search with / and asks it to focus the box', () => {
    const { layout, navigate } = setup();
    const event = new KeyboardEvent('keydown', { key: '/', cancelable: true });
    layout.onKeydown(event);
    expect(navigate).toHaveBeenCalledWith(['/search'], { state: { focusQuery: true } });
    expect(event.defaultPrevented).toBe(true);
  });

  it('focuses the search box when it is already on the page, and leaves typing alone', () => {
    const { layout, navigate } = setup();
    const input = document.createElement('input');
    input.type = 'search';
    input.name = 'q';
    document.body.appendChild(input);
    layout.onKeydown(new KeyboardEvent('keydown', { key: '/' }));
    expect(document.activeElement).toBe(input);
    expect(navigate).not.toHaveBeenCalled();

    const typed = new KeyboardEvent('keydown', { key: '/' });
    Object.defineProperty(typed, 'target', { value: input });
    layout.onKeydown(typed);
    expect(navigate).not.toHaveBeenCalled();
    input.remove();
  });
});

@Component({ selector: 'app-blank-page', template: '' })
class BlankPage {}
