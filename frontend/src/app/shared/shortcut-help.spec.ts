import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ShortcutHelp } from './shortcut-help';

@Component({
  imports: [ShortcutHelp],
  template: `
    <input id="box" />
    <app-shortcut-help [shortcuts]="table" [(open)]="open" />
  `,
})
class Host {
  table = [
    { keys: 'j／k', label: '下一篇／上一篇' },
    { keys: '?', label: '顯示／隱藏快捷鍵說明' },
  ];
  open = signal(false);
}

describe('ShortcutHelp', () => {
  const press = (key: string, target: EventTarget = document) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    target.dispatchEvent(event);
    return event;
  };

  it('? toggles the panel, Esc closes it, typing is left alone', () => {
    const fixture = TestBed.createComponent(Host);
    const root = fixture.nativeElement as HTMLElement;
    document.body.appendChild(root);
    fixture.detectChanges();
    expect(root.querySelector('section')).toBeNull();
    expect(press('Escape').defaultPrevented).toBe(false);

    press('?');
    fixture.detectChanges();
    expect(fixture.componentInstance.open()).toBe(true);
    expect(root.querySelectorAll('dt').length).toBe(2);

    press('Escape');
    fixture.detectChanges();
    expect(root.querySelector('section')).toBeNull();

    press('?', root.querySelector('#box')!);
    expect(fixture.componentInstance.open()).toBe(false);
    root.remove();
  });
});
