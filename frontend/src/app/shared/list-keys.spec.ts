import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ListKeys } from './list-keys';

@Component({
  imports: [ListKeys],
  template: `
    <input id="box" />
    <div appListKeys [listKeys]="['m']" (listKey)="keys.push($event)">
      <a rowTitle href="#a">A</a><button type="button">移除</button>
      <a rowTitle href="#b">B</a>
      <a rowTitle href="#c">C</a>
    </div>
  `,
})
class Host {
  keys: { key: string; index: number }[] = [];
}

describe('ListKeys', () => {
  let root: HTMLElement;
  let host: Host;

  beforeEach(() => {
    const fixture = TestBed.createComponent(Host);
    root = fixture.nativeElement;
    host = fixture.componentInstance;
    document.body.appendChild(root);
    fixture.detectChanges();
  });

  afterEach(() => root.remove());

  const press = (key: string, init: KeyboardEventInit = {}, target: EventTarget = document) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    return event;
  };
  const focused = () => document.activeElement?.textContent;

  it('moves focus down and up the titles, stopping at the ends', () => {
    expect(press('j').defaultPrevented).toBe(true);
    expect(focused()).toBe('A');
    press('j');
    press('j');
    press('j');
    expect(focused()).toBe('C');
    press('k');
    expect(focused()).toBe('B');
    press('k');
    press('k');
    expect(focused()).toBe('A');
  });

  it('starts at the top for k too', () => {
    press('k');
    expect(focused()).toBe('A');
  });

  it('leaves typing and modified keys alone', () => {
    const box = root.querySelector<HTMLInputElement>('#box')!;
    box.focus();
    expect(press('j', {}, box).defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(box);
    expect(press('j', { ctrlKey: true }).defaultPrevented).toBe(false);
  });

  it('hands a row key to the page with the focused row, and ignores it with no row chosen', () => {
    expect(press('m').defaultPrevented).toBe(false);
    expect(host.keys).toEqual([]);
    press('j');
    press('j');
    expect(press('m').defaultPrevented).toBe(true);
    expect(host.keys).toEqual([{ key: 'm', index: 1 }]);
    press('x'); // not one of the page's keys
    expect(host.keys.length).toBe(1);
  });
});
