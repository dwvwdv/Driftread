import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { AuthService, TotpFactor } from '../../services/auth';
import { ConfirmService } from '../../ui/confirm/confirm';
import { ToastService } from '../../ui/toast/toast';
import { AccountSecurity } from './account-security';

describe('AccountSecurity', () => {
  function setup(options: { factors?: TotpFactor[]; owes?: boolean; confirm?: boolean } = {}) {
    let factors = options.factors ?? [];
    const auth = {
      session: signal<{ user: { id: string } } | null>({ user: { id: 'user-1' } }),
      mfaRequired: signal(options.owes ?? false),
      totpFactors: vi.fn(async () => factors),
      enrollTotp: vi.fn(async () => ({
        factorId: 'factor-new',
        qrCode: 'data:image/svg+xml;utf-8,%3Csvg%2F%3E',
        secret: 'JBSWY3DPEHPK3PXP',
      })),
      confirmTotp: vi.fn(async (_id: string, code: string) => {
        if (code !== '123456') return { error: '驗證碼不正確' };
        factors = [{ id: 'factor-new', createdAt: '2026-12-23T00:00:00Z' }];
        return { error: null };
      }),
      removeTotp: vi.fn(async () => {
        factors = [];
        return { error: null };
      }),
    };
    const toast = { success: vi.fn() };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [AccountSecurity],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: auth },
        { provide: ToastService, useValue: toast },
        { provide: ConfirmService, useValue: { ask: async () => options.confirm ?? true } },
      ],
    });
    const fixture = TestBed.createComponent(AccountSecurity);
    fixture.detectChanges();
    const page = fixture.componentInstance as unknown as {
      code: string;
      start(): Promise<void>;
      confirmSetup(): Promise<void>;
      cancelSetup(): void;
      remove(f: TotpFactor): Promise<void>;
    };
    const settle = async () => {
      for (let i = 0; i < 5; i++) await Promise.resolve();
      fixture.detectChanges();
    };
    return { fixture, page, auth, toast, settle, element: fixture.nativeElement as HTMLElement };
  }

  it('sets up an authenticator: QR code and key shown, then confirmed with a code', async () => {
    const { page, auth, toast, settle, element } = setup();
    await settle();
    expect(element.querySelector('[data-mfa-state="off"]')).not.toBeNull();
    await page.start();
    await settle();
    expect(element.querySelector('[data-totp-secret]')?.textContent).toBe('JBSWY3DPEHPK3PXP');
    expect(element.querySelector('img.qr')?.getAttribute('src')).toContain('data:image/svg+xml');
    page.code = '000000';
    await page.confirmSetup();
    await settle();
    expect(element.textContent).toContain('驗證碼不正確');
    expect(element.querySelector('[data-totp-secret]')).not.toBeNull();
    page.code = '123456';
    await page.confirmSetup();
    await settle();
    expect(auth.confirmTotp).toHaveBeenLastCalledWith('factor-new', '123456');
    expect(toast.success).toHaveBeenCalled();
    expect(element.querySelector('[data-totp-secret]')).toBeNull();
    expect(element.querySelector('[data-mfa-state="on"]')).not.toBeNull();
    expect(element.querySelector('[data-rss-link-note] a')?.getAttribute('href')).toBe('/me/digest');
  });

  it('drops the shown key when setup is cancelled', async () => {
    const { page, settle, element } = setup();
    await settle();
    await page.start();
    await settle();
    page.cancelSetup();
    await settle();
    expect(element.querySelector('[data-totp-secret]')).toBeNull();
    expect(element.querySelector('[data-mfa-state="off"]')).not.toBeNull();
  });

  it('turns it off only after confirmation', async () => {
    const factor = { id: 'factor-1', createdAt: '2026-12-01T00:00:00Z' };
    const declined = setup({ factors: [factor], confirm: false });
    await declined.settle();
    expect(declined.element.querySelector('[data-mfa-state="on"]')).not.toBeNull();
    await declined.page.remove(factor);
    expect(declined.auth.removeTotp).not.toHaveBeenCalled();

    const accepted = setup({ factors: [factor] });
    await accepted.settle();
    await accepted.page.remove(factor);
    await accepted.settle();
    expect(accepted.auth.removeTotp).toHaveBeenCalledWith('factor-1');
    expect(accepted.element.querySelector('[data-mfa-state="off"]')).not.toBeNull();
  });

  it('asks for the code first when this session still owes it, without reading factors', async () => {
    const { auth, settle, element } = setup({ owes: true });
    await settle();
    expect(element.textContent).toContain('請先完成兩步驟驗證');
    expect(auth.totpFactors).not.toHaveBeenCalled();
  });
});
