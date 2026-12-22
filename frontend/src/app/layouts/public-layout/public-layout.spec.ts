import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Component } from '@angular/core';
import { provideRouter, Router } from '@angular/router';
import { OfflineReadingService } from '../../offline/offline-reading';
import { AuthService } from '../../services/auth';
import { ReadingStreamService } from '../../services/reading-stream';
import { PublicLayout } from './public-layout';

describe('PublicLayout offline integration', () => {
  function setup() {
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
      signOut: vi.fn(async () => void calls.push('signOut')),
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [PublicLayout],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: auth },
        { provide: OfflineReadingService, useValue: offline },
        { provide: ReadingStreamService, useValue: { totalUnread: signal(0) } },
      ],
    });
    const fixture = TestBed.createComponent(PublicLayout);
    fixture.detectChanges();
    return { fixture, offline, calls, el: fixture.nativeElement as HTMLElement };
  }

  it('clears the private offline cache before signing out', async () => {
    const { fixture, calls } = setup();
    await fixture.componentInstance.signOut();
    // reclaim() hands the reader back only if signOut() kept the session.
    expect(calls).toEqual(['clearAll', 'signOut', 'reclaim']);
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
        { provide: AuthService, useValue: { session: signal(null), userEmail: null, signOut: vi.fn() } },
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

@Component({ selector: 'app-blank-page', template: '' })
class BlankPage {}
