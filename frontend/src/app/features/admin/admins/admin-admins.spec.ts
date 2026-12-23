import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { AdminAccount, AdminService } from '../../../services/admin';
import { ConfirmService } from '../../../ui/confirm/confirm';
import { ToastService } from '../../../ui/toast/toast';
import { AdminAdmins } from './admin-admins';

const owner: AdminAccount = {
  user_id: 'u-owner',
  email: 'owner@example.com',
  owner: true,
  has_mfa: true,
  created_at: null,
  is_me: true,
};
const helper: AdminAccount = {
  user_id: 'u-helper',
  email: 'helper@example.com',
  owner: false,
  has_mfa: false,
  created_at: '2026-12-23T00:00:00Z',
  is_me: false,
};

describe('AdminAdmins', () => {
  function setup(overrides: Record<string, unknown> = {}, confirm = true) {
    const service = {
      admins: vi.fn(() => of([owner, helper])),
      addAdmin: vi.fn((email: string) =>
        of({ ...helper, user_id: 'u-new', email, has_mfa: true, created_at: null }),
      ),
      removeAdmin: vi.fn(() => of(undefined)),
      ...overrides,
    };
    const toast = { success: vi.fn(), warning: vi.fn() };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [AdminAdmins],
      providers: [
        { provide: AdminService, useValue: service },
        { provide: ToastService, useValue: toast },
        { provide: ConfirmService, useValue: { ask: async () => confirm } },
      ],
    });
    const fixture = TestBed.createComponent(AdminAdmins);
    fixture.detectChanges();
    const page = fixture.componentInstance as unknown as {
      email: string;
      add(): void;
      remove(a: AdminAccount): Promise<void>;
    };
    return { fixture, page, service, toast, element: fixture.nativeElement as HTMLElement };
  }

  it('lists admins and who still needs two-step verification', () => {
    const { element } = setup();
    const rows = element.querySelectorAll('.accounts li');
    expect(rows.length).toBe(2);
    expect(rows[0].textContent).toContain('固定管理員');
    expect(rows[0].querySelector('button')).toBeNull();
    expect(rows[1].querySelector('[data-no-mfa]')).not.toBeNull();
    expect(rows[1].querySelector('button')?.getAttribute('aria-label')).toBe(
      '移除：helper@example.com',
    );
  });

  it('adds an existing account by email', () => {
    const { fixture, page, service, toast, element } = setup();
    page.email = 'bad';
    page.add();
    expect(service.addAdmin).not.toHaveBeenCalled();
    expect(toast.warning).toHaveBeenCalled();
    page.email = ' new@example.com ';
    page.add();
    fixture.detectChanges();
    expect(service.addAdmin).toHaveBeenCalledWith('new@example.com');
    expect(element.querySelectorAll('.accounts li').length).toBe(3);
    expect(page.email).toBe('');
  });

  it('removes only after confirmation', async () => {
    const declined = setup({}, false);
    await declined.page.remove(helper);
    expect(declined.service.removeAdmin).not.toHaveBeenCalled();
    const accepted = setup();
    await accepted.page.remove(helper);
    accepted.fixture.detectChanges();
    expect(accepted.service.removeAdmin).toHaveBeenCalledWith('u-helper');
    expect(accepted.element.querySelectorAll('.accounts li').length).toBe(1);
    await accepted.page.remove(owner);
    expect(accepted.service.removeAdmin).toHaveBeenCalledTimes(1);
  });

  it('says the list is unknown when it cannot load', () => {
    const { element } = setup({ admins: () => throwError(() => new Error('down')) });
    expect(element.textContent).toContain('無法讀取管理員名單');
  });
});
