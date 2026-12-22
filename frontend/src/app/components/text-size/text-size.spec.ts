import { TestBed } from '@angular/core/testing';
import { ReaderTextSizeService } from '../../services/reader-text-size';
import { TextSize } from './text-size';

describe('TextSize', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  function render() {
    const fixture = TestBed.createComponent(TextSize);
    fixture.detectChanges();
    const buttons = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button'));
    return { fixture, buttons };
  }

  it('steps the size and toggles 黑體', () => {
    const { fixture, buttons } = render();
    const [smaller, larger, sans] = buttons;
    larger.click();
    expect(TestBed.inject(ReaderTextSizeService).scale()).toBe(1.15);
    smaller.click();
    smaller.click();
    fixture.detectChanges();
    expect(smaller.disabled).toBe(true);

    expect(sans.getAttribute('aria-pressed')).toBe('false');
    sans.click();
    fixture.detectChanges();
    expect(sans.getAttribute('aria-pressed')).toBe('true');
    expect(sans.title).toBe('改回明體');
  });
});
