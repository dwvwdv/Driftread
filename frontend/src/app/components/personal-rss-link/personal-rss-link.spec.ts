import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { of, Subject, throwError } from 'rxjs';
import { PersonalRssLink } from './personal-rss-link';
import { AuthService } from '../../services/auth';
import { DigestService, RssLinkCreated, RssLinkStatus } from '../../services/digest';
import { ConfirmService } from '../../ui/confirm/confirm';
import { ToastService } from '../../ui/toast/toast';

describe('PersonalRssLink', () => {
  let session: ReturnType<typeof signal<{ user: { id: string } } | null>>;
  let creates: Subject<RssLinkCreated>[];
  let deletes: number;
  let confirmAnswer: boolean;
  let toast: { success: ReturnType<typeof vi.fn>; danger: ReturnType<typeof vi.fn> };

  function setup(
    status: RssLinkStatus | 'fail' = { exists: false, created_at: null, last_used_at: null },
  ) {
    session = signal<{ user: { id: string } } | null>({ user: { id: 'user-1' } });
    creates = [];
    deletes = 0;
    confirmAnswer = true;
    toast = { success: vi.fn(), danger: vi.fn() };
    const api = {
      rssLink: () => (status === 'fail' ? throwError(() => new Error('down')) : of(status)),
      createRssLink: () => {
        const s = new Subject<RssLinkCreated>();
        creates.push(s);
        return s;
      },
      deleteRssLink: () => {
        deletes++;
        return of(undefined);
      },
      rssLinkUrl: (token: string, origin: string) => `${origin}/api/rss/personal/${token}`,
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [PersonalRssLink],
      providers: [
        { provide: AuthService, useValue: { session } },
        { provide: DigestService, useValue: api },
        { provide: ConfirmService, useValue: { ask: async () => confirmAnswer } },
        { provide: ToastService, useValue: toast },
      ],
    });
    const fixture = TestBed.createComponent(PersonalRssLink);
    fixture.detectChanges();
    fixture.detectChanges();
    return { fixture, cmp: fixture.componentInstance, el: fixture.nativeElement as HTMLElement };
  }

  it('shows the address once, right after it is made', async () => {
    const { fixture, cmp, el } = setup();
    expect(el.textContent).toContain('產生訂閱網址');
    await cmp.create();
    creates[0].next({ token: 'tok', created_at: '2026-12-23T00:00:00Z' });
    fixture.detectChanges();
    const input = el.querySelector<HTMLInputElement>('#rss-link-url')!;
    expect(input.value).toBe(`${location.origin}/api/rss/personal/tok`);
    expect(el.textContent).toContain('重新產生網址');
  });

  it('an existing address is described without showing it, and replacing it asks first', async () => {
    const { fixture, cmp, el } = setup({
      exists: true,
      created_at: '2026-12-20T00:00:00Z',
      last_used_at: null,
    });
    expect(el.querySelector('#rss-link-url')).toBeNull();
    expect(el.querySelector('[data-rss-link-state]')?.textContent).toContain('2026-12-20');
    confirmAnswer = false;
    await cmp.create();
    expect(creates.length).toBe(0);
    confirmAnswer = true;
    await cmp.remove();
    fixture.detectChanges();
    expect(deletes).toBe(1);
    expect(el.textContent).toContain('產生訂閱網址');
  });

  it('a failed status read offers a retry', () => {
    const { el } = setup('fail');
    expect(el.textContent).toContain('down');
    expect(el.textContent).toContain('重試');
  });

  it('a new account never sees the previous account’s address', async () => {
    const { fixture, cmp, el } = setup();
    await cmp.create();
    creates[0].next({ token: 'tok', created_at: '2026-12-23T00:00:00Z' });
    session.set({ user: { id: 'user-2' } });
    fixture.detectChanges();
    expect(el.querySelector('#rss-link-url')).toBeNull();
  });
});
