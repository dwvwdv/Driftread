import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { Subject } from 'rxjs';
import { MuteKeywords, MAX_MUTE_KEYWORDS } from './mute-keywords';
import { AuthService } from '../../services/auth';
import { MeService } from '../../services/me';
import { ToastService } from '../../ui/toast/toast';
import { MuteKeyword } from '../../models';

function kw(id: string, keyword: string): MuteKeyword {
  return { id, keyword, created_at: '2026-12-11T00:00:00Z' };
}

describe('MuteKeywords', () => {
  let session: ReturnType<typeof signal<{ user: { id: string } } | null>>;
  let listCalls: Subject<MuteKeyword[]>[];
  let addCalls: { keyword: string; reply: Subject<MuteKeyword> }[];
  let removeCalls: { id: string; reply: Subject<void> }[];
  let toast: { info: ReturnType<typeof vi.fn>; danger: ReturnType<typeof vi.fn> };

  function setup() {
    session = signal<{ user: { id: string } } | null>({ user: { id: 'user-1' } });
    listCalls = [];
    addCalls = [];
    removeCalls = [];
    toast = { info: vi.fn(), danger: vi.fn() };
    const me = {
      listMuteKeywords: () => {
        const s = new Subject<MuteKeyword[]>();
        listCalls.push(s);
        return s;
      },
      addMuteKeyword: (keyword: string) => {
        const reply = new Subject<MuteKeyword>();
        addCalls.push({ keyword, reply });
        return reply;
      },
      removeMuteKeyword: (id: string) => {
        const reply = new Subject<void>();
        removeCalls.push({ id, reply });
        return reply;
      },
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [MuteKeywords],
      providers: [
        { provide: AuthService, useValue: { session } },
        { provide: MeService, useValue: me },
        { provide: ToastService, useValue: toast },
      ],
    });
    const fixture = TestBed.createComponent(MuteKeywords);
    fixture.detectChanges();
    return { fixture, cmp: fixture.componentInstance };
  }

  it('loads the keywords for the signed-in user', () => {
    const { cmp } = setup();
    expect(cmp.loading()).toBe(true);
    listCalls[0].next([kw('k1', 'crypto')]);
    expect(cmp.loading()).toBe(false);
    expect(cmp.keywords().map((k) => k.keyword)).toEqual(['crypto']);
  });

  it('shows an error when the list fails and retries on load()', () => {
    const { cmp } = setup();
    listCalls[0].error(new Error('boom'));
    expect(cmp.error()).not.toBe('');
    cmp.load();
    listCalls[1].next([]);
    expect(cmp.error()).toBe('');
  });

  it('adds a keyword after the server confirms, collapsing whitespace', () => {
    const { cmp } = setup();
    listCalls[0].next([]);
    cmp.draft.set('  big   sale ');
    cmp.add();
    expect(addCalls[0].keyword).toBe('big sale');
    expect(cmp.keywords()).toEqual([]);
    addCalls[0].reply.next(kw('k2', 'big sale'));
    expect(cmp.keywords().map((k) => k.keyword)).toEqual(['big sale']);
    expect(cmp.draft()).toBe('');
  });

  it('rejects a case-insensitive duplicate without calling the server', () => {
    const { cmp } = setup();
    listCalls[0].next([kw('k1', 'Crypto')]);
    cmp.draft.set('crypto');
    cmp.add();
    expect(addCalls).toHaveLength(0);
    expect(toast.info).toHaveBeenCalled();
  });

  it('keeps the draft and toasts when adding fails', () => {
    const { cmp } = setup();
    listCalls[0].next([]);
    cmp.draft.set('crypto');
    cmp.add();
    addCalls[0].reply.error(new Error('nope'));
    expect(cmp.keywords()).toEqual([]);
    expect(cmp.draft()).toBe('crypto');
    expect(cmp.adding()).toBe(false);
    expect(toast.danger).toHaveBeenCalled();
  });

  it('blocks adding once the cap is reached', () => {
    const { cmp } = setup();
    listCalls[0].next(Array.from({ length: MAX_MUTE_KEYWORDS }, (_, i) => kw(`k${i}`, `w${i}`)));
    expect(cmp.full()).toBe(true);
    cmp.draft.set('another');
    cmp.add();
    expect(addCalls).toHaveLength(0);
  });

  it('removes a keyword after the server confirms and ignores a double press', () => {
    const { cmp } = setup();
    const row = kw('k1', 'crypto');
    listCalls[0].next([row]);
    cmp.remove(row);
    cmp.remove(row);
    expect(removeCalls).toHaveLength(1);
    expect(cmp.keywords()).toHaveLength(1);
    removeCalls[0].reply.next();
    expect(cmp.keywords()).toEqual([]);
    expect(cmp.removing().size).toBe(0);
  });

  it('keeps the keyword when removing fails', () => {
    const { cmp } = setup();
    const row = kw('k1', 'crypto');
    listCalls[0].next([row]);
    cmp.remove(row);
    removeCalls[0].reply.error(new Error('nope'));
    expect(cmp.keywords()).toEqual([row]);
    expect(toast.danger).toHaveBeenCalled();
  });

  it('ignores a stale list response after switching accounts', () => {
    const { fixture, cmp } = setup();
    session.set({ user: { id: 'user-2' } });
    fixture.detectChanges();
    expect(listCalls).toHaveLength(2);
    listCalls[1].next([kw('b1', 'bob')]);
    listCalls[0].next([kw('a1', 'alice')]);
    expect(cmp.keywords().map((k) => k.keyword)).toEqual(['bob']);
  });

  it('drops an add that lands after the account changed', () => {
    const { fixture, cmp } = setup();
    listCalls[0].next([]);
    cmp.draft.set('crypto');
    cmp.add();
    session.set({ user: { id: 'user-2' } });
    fixture.detectChanges();
    listCalls[1].next([]);
    addCalls[0].reply.next(kw('k1', 'crypto'));
    expect(cmp.keywords()).toEqual([]);
  });
});
