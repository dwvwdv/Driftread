import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router, UrlTree } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { vi, Mock } from 'vitest';
import { AdminUnlock } from './admin-unlock';
import { AuthService } from '../../../services/auth';
import { ManageSessionService } from '../../../services/manage-session';

interface Page {
  email: string;
  password: string;
  code: string;
  submit(): Promise<void>;
  useAnotherAccount(): Promise<void>;
  step(): string;
  error(): string;
}

describe('console entry with the account two-step code', () => {
  let session: ReturnType<typeof signal<{ user: { id: string } } | null>>;
  let mfaRequired: ReturnType<typeof signal<boolean>>;
  let signIn: ReturnType<typeof vi.fn>;
  let verifyTotp: ReturnType<typeof vi.fn>;
  let totpFactors: ReturnType<typeof vi.fn>;
  let signOut: ReturnType<typeof vi.fn>;
  let access: ReturnType<typeof vi.fn>;
  let elevate: ReturnType<typeof vi.fn>;
  let navigate: Mock<(url: string | UrlTree) => Promise<boolean>>;
  let redirect: string;

  beforeEach(() => {
    session = signal(null);
    mfaRequired = signal(false);
    signIn = vi.fn(async () => {
      session.set({ user: { id: 'owner' } });
      return { error: null, mfaRequired: false };
    });
    verifyTotp = vi.fn().mockResolvedValue({ error: null });
    totpFactors = vi.fn().mockResolvedValue([{ id: 'f1', createdAt: '2026-12-01T00:00:00Z' }]);
    signOut = vi.fn(async () => session.set(null));
    access = vi.fn().mockResolvedValue(true);
    elevate = vi.fn().mockResolvedValue(undefined);
    navigate = vi.fn<(url: string | UrlTree) => Promise<boolean>>().mockResolvedValue(true);
    redirect = '/manage/feeds';
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [AdminUnlock],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            isConfigured: () => true,
            ready: Promise.resolve(),
            session,
            mfaRequired,
            userEmail: 'owner@example.com',
            signIn,
            verifyTotp,
            totpFactors,
            signOut,
          },
        },
        { provide: ManageSessionService, useValue: { access, elevate, clear: vi.fn() } },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              get queryParamMap() {
                return convertToParamMap({ redirect });
              },
            },
          },
        },
      ],
    });
    TestBed.inject(Router).navigateByUrl = (url) => navigate(url);
  });

  async function setup() {
    const fixture = TestBed.createComponent(AdminUnlock);
    fixture.detectChanges();
    for (let i = 0; i < 5; i++) await Promise.resolve();
    fixture.detectChanges();
    const page = fixture.componentInstance as unknown as Page;
    page.email = 'owner@example.com';
    page.password = 'test-password';
    return { fixture, page };
  }

  it('signs in, then needs a fresh authenticator code before opening the console', async () => {
    const { page } = await setup();
    expect(page.step()).toBe('password');
    await page.submit();
    expect(signIn).toHaveBeenCalledWith('owner@example.com', 'test-password');
    expect(page.password).toBe('');
    expect(page.step()).toBe('code');
    expect(elevate).not.toHaveBeenCalled();
    page.code = '012345';
    await page.submit();
    expect(verifyTotp).toHaveBeenCalledWith('012345');
    expect(elevate).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenCalledWith('/manage/feeds');
  });

  it('starts at the code for an admin who is already signed in', async () => {
    session.set({ user: { id: 'owner' } });
    const { page } = await setup();
    expect(page.step()).toBe('code');
    expect(signIn).not.toHaveBeenCalled();
  });

  it('keeps the console shut on a wrong code', async () => {
    session.set({ user: { id: 'owner' } });
    verifyTotp.mockResolvedValue({ error: '驗證碼不正確' });
    const { page } = await setup();
    page.code = '000000';
    await page.submit();
    expect(page.error()).toContain('驗證碼不正確');
    expect(elevate).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('sends an admin without two-step verification to set it up', async () => {
    session.set({ user: { id: 'owner' } });
    totpFactors.mockResolvedValue([]);
    const { fixture, page } = await setup();
    expect(page.step()).toBe('setup');
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('a[href="/me/security"]')).not.toBeNull();
    expect(element.querySelector('button[type="submit"]')).toBeNull();
  });

  it('says when the signed-in account has no access, and can switch account', async () => {
    session.set({ user: { id: 'reader' } });
    access.mockResolvedValue(false);
    const { page } = await setup();
    expect(page.step()).toBe('denied');
    expect(totpFactors).not.toHaveBeenCalled();
    await page.useAnotherAccount();
    expect(signOut).toHaveBeenCalled();
    expect(page.step()).toBe('password');
  });

  it('asks for the owed code first when the session has not verified yet', async () => {
    session.set({ user: { id: 'owner' } });
    mfaRequired.set(true);
    const { page } = await setup();
    expect(page.step()).toBe('code');
    expect(access).not.toHaveBeenCalled();
  });

  it('shows the server reason when opening the console fails', async () => {
    session.set({ user: { id: 'owner' } });
    elevate.mockRejectedValue(
      new HttpErrorResponse({ status: 401, error: { detail: '請重新輸入驗證器上的代碼再進入後台' } }),
    );
    const { page } = await setup();
    page.code = '012345';
    await page.submit();
    expect(page.error()).toContain('請重新輸入驗證器上的代碼');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('only returns to console pages after entering', async () => {
    session.set({ user: { id: 'owner' } });
    redirect = 'https://evil.example/manage';
    const { page } = await setup();
    page.code = '012345';
    await page.submit();
    expect(navigate).toHaveBeenCalledWith('/manage/dashboard');
  });
});
