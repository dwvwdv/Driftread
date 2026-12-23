import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Navigation, RouterLink, convertToParamMap, provideRouter, Router } from '@angular/router';
import { By } from '@angular/platform-browser';
import { DigestMemory, digestKey } from '../../services/digest-memory';
import { MeService } from '../../services/me';
import { ReadEvents } from '../../services/read-events';
import { ToastService } from '../../ui/toast/toast';
import { of, Subject, throwError } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { AuthService } from '../../services/auth';
import { DailyDigestResult, DigestService } from '../../services/digest';
import { DailyDigest } from './daily-digest';

// The page also renders PersonalRssLink (its own spec covers it).
const noLink = () => of({ exists: false, created_at: null, last_used_at: null });

describe('DailyDigest', () => {
  function setup(loggedIn = true) {
    const session = signal<null | {user:{id:string}}>(loggedIn ? {user:{id:'a'}} : null);
    const api = { get: vi.fn().mockReturnValue(of({date:'2026-10-09',timezone:'UTC',items:[],truncated:false})), rss: vi.fn(), rssLink: noLink };
    TestBed.configureTestingModule({ imports:[DailyDigest], providers:[provideRouter([]),
      {provide:AuthService,useValue:{session}}, {provide:DigestService,useValue:api}] });
    const fixture = TestBed.createComponent(DailyDigest); fixture.detectChanges();
    return {fixture,api,session,component:fixture.componentInstance};
  }
  it('requires login and never queries an anonymous digest', () => {
    const {api,fixture} = setup(false); expect(api.get).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('登入');
  });
  it('sends date and IANA timezone and renders empty state', () => {
    const {api,fixture,component} = setup();
    component.timezone='Asia/Taipei'; component.setDay('2026-10-09'); fixture.detectChanges();
    expect(api.get).toHaveBeenLastCalledWith('2026-10-09','Asia/Taipei');
    expect(fixture.nativeElement.textContent).toContain('沒有符合條件');
    const links = [...fixture.nativeElement.querySelectorAll('ob-empty a')].map((a: HTMLAnchorElement) => a.getAttribute('href'));
    expect(links).toEqual(['/me/stream', '/']);
  });
  it('cancels prior responses and purges on account logout', () => {
    const {api,session,fixture,component} = setup();
    const pending = new Subject<DailyDigestResult>(); api.get.mockReturnValue(pending); component.load();
    session.set(null); fixture.detectChanges();
    pending.next({date:'old',timezone:'UTC',items:[],truncated:false});
    expect(component.result()).toBeNull();
  });
  it('account switch cancels old digest and RSS responses', () => {
    const {api,session,fixture,component} = setup();
    const pending = new Subject<DailyDigestResult>(); const rss = new Subject<string>();
    api.get.mockReturnValue(pending); api.rss.mockReturnValue(rss);
    component.load(); component.downloadRss();
    api.get.mockReturnValue(new Subject<DailyDigestResult>());
    session.set({user:{id:'b'}}); fixture.detectChanges();
    expect(rss.observed).toBe(false);
    pending.next({date:'old',timezone:'UTC',items:[],truncated:false});
    // Account B has a separate fresh query subscription.
    expect(component.result()).toBeNull();
  });
  it('destroy cancels pending requests and anonymous RSS never queries', () => {
    const {api,fixture,component,session} = setup();
    const pending = new Subject<DailyDigestResult>(); const rss = new Subject<string>();
    api.get.mockReturnValue(pending); api.rss.mockReturnValue(rss);
    component.load(); component.downloadRss(); fixture.destroy();
    expect(pending.observed).toBe(false); expect(rss.observed).toBe(false);
    session.set(null); component.downloadRss(); expect(api.rss).toHaveBeenCalledTimes(1);
  });
  it('shows query errors without stale data', () => {
    const {api,component} = setup(); api.get.mockReturnValue(throwError(() => new Error('bad zone'))); component.load();
    expect(component.result()).toBeNull(); expect(component.error()).toContain('無法載入');
  });
  it('keeps the page across a token refresh for the same reader', () => {
    const {api,session,fixture,component} = setup();
    expect(api.get).toHaveBeenCalledTimes(1);
    const rss = new Subject<string>(); api.rss.mockReturnValue(rss); component.downloadRss();
    session.set({user:{id:'a'}}); fixture.detectChanges();
    expect(api.get).toHaveBeenCalledTimes(1);
    expect(rss.observed).toBe(true);
    expect(component.result()).not.toBeNull();
  });
  it('steps between days and never past today', () => {
    const {api,component} = setup();
    const today = component.today;
    component.shiftDay(1);
    expect(component.day()).toBe(today);
    expect(component.isToday()).toBe(true);
    component.setDay('2026-03-01'); component.shiftDay(-1);
    expect(component.day()).toBe('2026-02-28');
    component.setDay('2024-03-01'); component.shiftDay(-1);
    expect(component.day()).toBe('2024-02-29');
    component.setDay('2026-12-31'); component.shiftDay(1);
    expect(component.day() <= today).toBe(true);
    expect(api.get).toHaveBeenLastCalledWith(component.day(), component.timezone);
  });
  it('[ and ] step between days, not past today and not while typing', () => {
    const {component} = setup();
    const press = (key: string, target?: EventTarget) => {
      const event = new KeyboardEvent('keydown', { key, cancelable: true });
      if (target) Object.defineProperty(event, 'target', { value: target });
      component.onKeydown(event);
      return event;
    };
    component.setDay('2026-03-01');
    expect(press('[').defaultPrevented).toBe(true);
    expect(component.day()).toBe('2026-02-28');
    press(']');
    expect(component.day()).toBe('2026-03-01');
    press('[', document.createElement('input'));
    expect(component.day()).toBe('2026-03-01');
    component.setDay(component.today);
    expect(press(']').defaultPrevented).toBe(false);
    expect(component.day()).toBe(component.today);
  });
  it('ignores [ and ] signed out', () => {
    const {component} = setup(false);
    const before = component.day();
    component.onKeydown(new KeyboardEvent('keydown', { key: '[' }));
    expect(component.day()).toBe(before);
  });
  it('renders rows with the source and a plain-text preview', () => {
    const {api,fixture,component} = setup();
    api.get.mockReturnValue(of({date:'2026-10-09',timezone:'UTC',truncated:true,items:[
      {id:'x',title:'<i>標題</i>',summary:'<p>內文 <b>重點</b></p>',feed_title:'來源甲'}]}));
    component.load(); fixture.detectChanges();
    const text: string = fixture.nativeElement.textContent;
    expect(text).toContain('<i>標題</i>');
    expect(text).toContain('內文 重點');
    expect(text).toContain('來源甲');
    expect(text).toContain('超過 100 篇');
    expect(fixture.nativeElement.querySelector('ob-list-row b')).toBeNull();
    // No stream time from the server: no time shown.
    expect(fixture.nativeElement.querySelector('ob-list-row time')).toBeNull();
  });

  it('links the source name to its page when the server names the source', () => {
    const {api,fixture,component} = setup();
    api.get.mockReturnValue(of({date:'2026-10-09',timezone:'UTC',truncated:false,items:[
      {id:'x',title:'t',summary:null,feed_title:'來源甲',feed_id:'feed-9'},
      {id:'y',title:'u',summary:null,feed_title:'來源乙'}]}));
    component.load(); fixture.detectChanges();
    const link: HTMLAnchorElement = fixture.nativeElement.querySelector('ob-list-row a.feed');
    expect(link.textContent).toBe('來源甲');
    expect(link.getAttribute('href')).toBe('/feeds/feed-9');
    expect(fixture.nativeElement.querySelectorAll('ob-list-row a.feed').length).toBe(1);
  });
  it('shows each article\'s time in the digest\'s own time zone', () => {
    const {api,fixture,component} = setup();
    api.get.mockReturnValue(of({date:'2026-10-09',timezone:'Asia/Taipei',truncated:false,items:[
      {id:'x',title:'T',summary:null,feed_title:null,timeline_at:'2026-10-09T01:05:00Z'},
      {id:'y',title:'U',summary:null,feed_title:null,timeline_at:null,published_at:'2026-10-08T23:30:00Z'}]}));
    component.load(); fixture.detectChanges();
    const times = Array.from(fixture.nativeElement.querySelectorAll('ob-list-row time') as NodeListOf<HTMLTimeElement>);
    expect(times.map((t) => t.textContent?.trim())).toEqual(['09:05', '07:30']);
    expect(times[0].getAttribute('datetime')).toBe('2026-10-09T01:05:00Z');
  });

  describe('day and zone in the URL', () => {
    function linked(query: Record<string, string>) {
      const session = signal<null | { user: { id: string } }>({ user: { id: 'a' } });
      const api = {
        get: vi.fn().mockReturnValue(of({ date: '2026-10-01', timezone: 'UTC', items: [], truncated: false })),
        rss: vi.fn(), rssLink: noLink,
      };
      TestBed.configureTestingModule({
        imports: [DailyDigest],
        providers: [
          provideRouter([]),
          { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(query) } } },
          { provide: AuthService, useValue: { session } },
          { provide: DigestService, useValue: api },
        ],
      });
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      const fixture = TestBed.createComponent(DailyDigest);
      fixture.detectChanges();
      return { api, navigate, component: fixture.componentInstance };
    }

    it('opens on the linked day and zone, so returning from an article keeps them', () => {
      const { api, component } = linked({ day: '2026-10-01', tz: 'Asia/Tokyo' });
      expect(component.day()).toBe('2026-10-01');
      expect(api.get).toHaveBeenCalledWith('2026-10-01', 'Asia/Tokyo');
    });

    it('ignores a malformed, impossible or future day', () => {
      for (const day of ['2026-02-30', 'yesterday', '9999-01-01']) {
        TestBed.resetTestingModule();
        const { component } = linked({ day });
        expect(component.day()).toBe(component.today);
      }
    });

    it('writes the chosen day and a changed zone back, leaving defaults out', () => {
      const { navigate, component } = linked({});
      component.setDay('2026-09-30');
      expect(navigate.mock.calls.at(-1)?.[1]?.queryParams).toEqual({ day: '2026-09-30', tz: null });
      component.timezone = 'Pacific/Chatham';
      component.submit();
      expect(navigate.mock.calls.at(-1)?.[1]?.queryParams).toEqual({ day: '2026-09-30', tz: 'Pacific/Chatham' });
      component.setDay(component.today);
      expect(navigate.mock.calls.at(-1)?.[1]?.queryParams?.['day']).toBeNull();
      expect(navigate.mock.calls.at(-1)?.[1]?.replaceUrl).toBe(true);
    });
  });
});

describe('DailyDigest back from an article', () => {
  const item = (id: string) => ({ id, title: `標題 ${id}`, summary: null, feed_title: 'Feed' });
  const result: DailyDigestResult = { date: '2026-10-09', timezone: 'UTC', items: [item('a'), item('b')], truncated: false };

  function render(memory: DigestMemory, history: boolean) {
    const api = { get: vi.fn().mockReturnValue(of(result)), rss: vi.fn(), rssLink: noLink };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [DailyDigest],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { session: signal({ user: { id: 'a' } }) } },
        { provide: DigestService, useValue: api },
        { provide: DigestMemory, useValue: memory },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap({ day: '2026-10-09', tz: 'UTC' }) } },
        },
      ],
    });
    vi.spyOn(TestBed.inject(Router), 'currentNavigation').mockReturnValue(
      history ? ({ trigger: 'popstate', extras: {} } as Navigation) : null,
    );
    const fixture = TestBed.createComponent(DailyDigest);
    fixture.detectChanges();
    return { fixture, api };
  }

  it('shows the same day again without asking for it', () => {
    const memory = new DigestMemory();
    render(memory, false).fixture.destroy();
    const { fixture, api } = render(memory, true);
    expect(api.get).not.toHaveBeenCalled();
    expect(fixture.componentInstance.result()?.items.map((a) => a.id)).toEqual(['a', 'b']);
  });

  it('asks again when opened from a link', () => {
    const memory = new DigestMemory();
    render(memory, false).fixture.destroy();
    expect(render(memory, false).api.get).toHaveBeenCalledTimes(1);
  });

  it('dims the articles already read and marks the one opened', () => {
    const memory = new DigestMemory();
    const { fixture } = render(memory, false);
    fixture.componentInstance.result.update((day) =>
      day ? { ...day, items: [{ ...day.items[0], is_read: true }, day.items[1]] } : day,
    );
    fixture.detectChanges();
    const links = () =>
      Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('a[rowTitle]')).map((a) =>
        a.classList.contains('is-read'),
      );
    expect(links()).toEqual([true, false]);
    fixture.componentInstance.opened(fixture.componentInstance.result()!.items[1]);
    fixture.detectChanges();
    expect(links()).toEqual([true, true]);
    expect(memory.restore(digestKey('2026-10-09', 'UTC'), 'a')?.items[1].is_read).toBe(true);
  });

  it('tells the reader which day an article was opened from', () => {
    const { fixture } = render(new DigestMemory(), false);
    const link = fixture.debugElement.query(By.css('a[rowTitle]')).injector.get(RouterLink);
    expect(link.state).toEqual({ walk: 'digest', key: digestKey('2026-10-09', 'UTC') });
  });
});

describe('DailyDigest mark the day read', () => {
  const item = (id: string, isRead: boolean) => ({ id, title: `標題 ${id}`, summary: null, feed_title: 'Feed', is_read: isRead });

  function setup(write: () => ReturnType<MeService['markAllRead']>) {
    const calls: unknown[] = [];
    const toasts: string[] = [];
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [DailyDigest],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { session: signal({ user: { id: 'a' } }) } },
        {
          provide: DigestService,
          useValue: {
            get: () =>
              of({ date: '2026-10-09', timezone: 'UTC', items: [item('a', true), item('b', false), item('c', false)], truncated: false }),
            rss: vi.fn(), rssLink: noLink,
          },
        },
        {
          provide: MeService,
          useValue: {
            markAllRead: (body: unknown) => {
              calls.push(body);
              return write();
            },
          },
        },
        { provide: ToastService, useValue: { info: (t: string) => toasts.push(t), danger: (t: string) => toasts.push(t) } },
      ],
    });
    const fixture = TestBed.createComponent(DailyDigest);
    fixture.detectChanges();
    return { fixture, calls, toasts, root: fixture.nativeElement as HTMLElement };
  }

  const button = (root: HTMLElement) =>
    Array.from(root.querySelectorAll<HTMLButtonElement>('button')).find((b) => b.textContent?.includes('這天全部已讀'));

  it('marks the unread articles of the day read in one request', () => {
    const { fixture, calls, toasts, root } = setup(() => of({ marked: 2 }));
    const announced: unknown[] = [];
    TestBed.inject(ReadEvents).changes.subscribe((change) => announced.push(change));
    expect(button(root)?.textContent).toContain('2 篇');
    button(root)!.click();
    fixture.detectChanges();
    expect(calls).toEqual([{ article_ids: ['b', 'c'] }]);
    expect(fixture.componentInstance.result()!.items.every((a) => a.is_read)).toBe(true);
    expect(button(root)).toBeUndefined();
    expect(toasts).toEqual(['已標記 2 篇為已讀']);
    // 我的閱讀 and the unread count in the nav follow.
    expect(announced).toEqual([{ articleIds: ['b', 'c'], isRead: true }]);
  });

  it('puts them back when the write fails', () => {
    const { fixture, toasts } = setup(() => throwError(() => new HttpErrorResponse({ status: 500 })));
    fixture.componentInstance.markDayRead();
    expect(fixture.componentInstance.result()!.items.map((a) => a.is_read)).toEqual([true, false, false]);
    expect(toasts).toEqual(['標記已讀失敗']);
  });
});

describe('DailyDigest one row read', () => {
  const item = (id: string, isRead?: boolean) => ({ id, title: `標題 ${id}`, summary: null, feed_title: 'Feed', is_read: isRead });

  function setup(items: ReturnType<typeof item>[], fail = false) {
    const calls: string[] = [];
    const toasts: string[] = [];
    const write = (name: string) => (id: string) => {
      calls.push(`${name}:${id}`);
      return fail ? throwError(() => new HttpErrorResponse({ status: 500 })) : of(undefined);
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [DailyDigest],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { session: signal({ user: { id: 'a' } }) } },
        {
          provide: DigestService,
          useValue: { get: () => of({ date: '2026-10-09', timezone: 'UTC', items, truncated: false }), rss: vi.fn(), rssLink: noLink },
        },
        { provide: MeService, useValue: { markRead: write('read'), markUnread: write('unread') } },
        { provide: ToastService, useValue: { info: (t: string) => toasts.push(t), danger: (t: string) => toasts.push(t) } },
      ],
    });
    const fixture = TestBed.createComponent(DailyDigest);
    fixture.detectChanges();
    return { fixture, calls, toasts, root: fixture.nativeElement as HTMLElement };
  }

  it('toggles a row from its button and from m, and announces it', () => {
    const { fixture, calls, root } = setup([item('a', false), item('b', true)]);
    const announced: unknown[] = [];
    TestBed.inject(ReadEvents).changes.subscribe((change) => announced.push(change));
    const buttons = root.querySelectorAll<HTMLButtonElement>('button[aria-keyshortcuts="m"]');
    expect(buttons.length).toBe(2);
    buttons[0].click();
    fixture.componentInstance.onListKey({ key: 'm', index: 1 });
    expect(calls).toEqual(['read:a', 'unread:b']);
    expect(fixture.componentInstance.result()!.items.map((a) => a.is_read)).toEqual([true, false]);
    expect(announced).toEqual([
      { articleIds: ['a'], isRead: true },
      { articleIds: ['b'], isRead: false },
    ]);
  });

  it('puts the row back when the write fails', () => {
    const { fixture, toasts } = setup([item('a', false)], true);
    fixture.componentInstance.toggleRead(fixture.componentInstance.result()!.items[0]);
    expect(fixture.componentInstance.result()!.items[0].is_read).toBe(false);
    expect(toasts).toEqual(['標為已讀失敗']);
  });

  it('shows no button for rows without a read state', () => {
    const { calls, root, fixture } = setup([item('a')]);
    expect(root.querySelector('button[aria-keyshortcuts="m"]')).toBeNull();
    fixture.componentInstance.onListKey({ key: 'm', index: 0 });
    expect(calls).toEqual([]);
  });

  it('隱藏已讀 narrows the list on screen, and m acts on the row shown', () => {
    const { fixture, calls, root } = setup([item('a', true), item('b', false), item('c', false)]);
    const titles = () => Array.from(root.querySelectorAll('a[rowTitle]')).map((a) => a.textContent?.trim());
    (root.querySelector('.summary-row input[type=checkbox]') as HTMLInputElement).click();
    fixture.detectChanges();
    expect(titles()).toEqual(['標題 b', '標題 c']);
    fixture.componentInstance.onListKey({ key: 'm', index: 1 });
    fixture.detectChanges();
    expect(calls).toEqual(['read:c']);
    expect(titles()).toEqual(['標題 b']);
    fixture.componentInstance.toggleRead(fixture.componentInstance.visibleRows()[0].article);
    fixture.detectChanges();
    expect(root.textContent).toContain('這一天的文章都讀過了');
    expect(fixture.componentInstance.result()!.items.length).toBe(3);
  });
  it('the header button scrolls to the RSS subscription address', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [DailyDigest],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { session: signal({ user: { id: 'a' } }) } },
        {
          provide: DigestService,
          useValue: { get: () => of({ date: '2026-10-09', timezone: 'UTC', items: [], truncated: false }), rss: vi.fn(), rssLink: noLink },
        },
      ],
    });
    const fixture = TestBed.createComponent(DailyDigest);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const section = el.querySelector<HTMLElement>('#rss-link-section')!;
    section.scrollIntoView = vi.fn();
    const button = [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('RSS 訂閱網址'))!;
    button.click();
    expect(section.scrollIntoView).toHaveBeenCalled();
  });
});
