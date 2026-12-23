import { TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import { AdminService, RuntimeConfig, RuntimeKnob } from '../../../services/admin';
import { ConfirmService } from '../../../ui/confirm/confirm';
import { ToastService } from '../../../ui/toast/toast';
import { AdminRuntime } from './admin-runtime';

const knob = (overrides: Partial<RuntimeKnob>): RuntimeKnob => ({
  name: 'FEED_REFRESH_BATCH_SIZE',
  kind: 'int',
  group: 'refresh',
  group_label: '排程抓取',
  label: '每次最多抓幾個來源',
  help: '',
  minimum: 1,
  maximum: 1000,
  max_length: null,
  default: 50,
  environment: null,
  override: null,
  effective: 50,
  ...overrides,
});

const config = (): RuntimeConfig => ({
  version: 3,
  knobs: [
    knob({}),
    knob({
      name: 'FEED_REFRESH_ENABLED',
      kind: 'bool',
      label: '啟用排程抓取',
      default: true,
      effective: true,
      minimum: null,
      maximum: null,
    }),
    knob({
      name: 'ARTICLE_RETENTION_ENABLED',
      kind: 'bool',
      group: 'retention',
      group_label: '正文縮減',
      label: '啟用排程正文縮減',
      default: false,
      effective: false,
      minimum: null,
      maximum: null,
    }),
    knob({
      name: 'DISCOVERY_USER_AGENT',
      kind: 'str',
      group: 'network',
      group_label: '對外連線',
      label: 'User-Agent',
      default: 'Driftread/1.0',
      environment: 'Env-UA/1',
      effective: 'Env-UA/1',
      minimum: null,
      maximum: null,
      max_length: 200,
    }),
  ],
});

function setup(admin: Record<string, unknown>, confirmed = true) {
  const ask = vi.fn().mockResolvedValue(confirmed);
  TestBed.configureTestingModule({
    imports: [AdminRuntime],
    providers: [
      { provide: AdminService, useValue: admin },
      { provide: ToastService, useValue: { success: vi.fn(), warning: vi.fn() } },
      { provide: ConfirmService, useValue: { ask } },
    ],
  });
  const fixture = TestBed.createComponent(AdminRuntime);
  fixture.detectChanges();
  const page = fixture.componentInstance as unknown as {
    draft: () => Record<string, unknown>;
    setNumber(name: string, value: number | null): void;
    setBool(name: string, choice: string): void;
    setText(name: string, value: string): void;
    save(): Promise<void>;
  };
  return { fixture, page, ask };
}

describe('AdminRuntime', () => {
  it('groups the knobs and says where each value comes from', () => {
    const { fixture } = setup({ runtimeConfig: () => of(config()) });
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('排程抓取');
    expect(text).toContain('正文縮減');
    const ua = fixture.nativeElement.querySelector('[data-knob="DISCOVERY_USER_AGENT"]');
    expect(ua.textContent).toContain('目前生效：Env-UA/1（.env）');
    const batch = fixture.nativeElement.querySelector('[data-knob="FEED_REFRESH_BATCH_SIZE"]');
    expect(batch.textContent).toContain('（預設值）');
  });

  it('saves only the fields that are set, with the stored version', async () => {
    const saveGlobalSetting = vi.fn().mockReturnValue(of({}));
    const { page } = setup({ runtimeConfig: () => of(config()), saveGlobalSetting });
    page.setNumber('FEED_REFRESH_BATCH_SIZE', 80);
    page.setBool('FEED_REFRESH_ENABLED', 'false');
    page.setText('DISCOVERY_USER_AGENT', '   ');
    await page.save();
    expect(saveGlobalSetting).toHaveBeenCalledWith(
      'runtime.overrides',
      { values: { FEED_REFRESH_BATCH_SIZE: 80, FEED_REFRESH_ENABLED: false } },
      3,
    );
  });

  it('asks before turning on a switch that deletes data, and keeps edits after a failed save', async () => {
    const failing = new Subject<unknown>();
    const saveGlobalSetting = vi.fn().mockReturnValue(failing);
    const { page, ask } = setup({ runtimeConfig: () => of(config()), saveGlobalSetting });
    page.setBool('ARTICLE_RETENTION_ENABLED', 'true');
    await page.save();
    expect(ask).toHaveBeenCalledOnce();
    failing.error(new Error('422'));
    expect(page.draft()['ARTICLE_RETENTION_ENABLED']).toBe(true);
  });

  it('does not save when the confirmation is declined', async () => {
    const saveGlobalSetting = vi.fn();
    const { page } = setup({ runtimeConfig: () => of(config()), saveGlobalSetting }, false);
    page.setBool('ARTICLE_RETENTION_ENABLED', 'true');
    await page.save();
    expect(saveGlobalSetting).not.toHaveBeenCalled();
  });

  it('shows an error with a retry when the settings cannot be read', () => {
    const { fixture } = setup({ runtimeConfig: () => throwError(() => new Error('down')) });
    expect(fixture.nativeElement.textContent).toContain('無法讀取執行設定');
  });
});
