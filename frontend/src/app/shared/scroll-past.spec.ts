import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ScrollPast } from './scroll-past';

type Callback = (entries: Partial<IntersectionObserverEntry>[]) => void;

class FakeObserver {
  static last: FakeObserver | null = null;
  disconnected = false;
  constructor(public callback: Callback) {
    FakeObserver.last = this;
  }
  observe(): void {}
  disconnect(): void {
    this.disconnected = true;
  }
}

@Component({
  imports: [ScrollPast],
  template: `<div appScrollPast [scrollPastEnabled]="enabled()" (scrolledPast)="count = count + 1"></div>`,
})
class Host {
  enabled = signal(true);
  count = 0;
}

function entry(isIntersecting: boolean, bottom: number): Partial<IntersectionObserverEntry> {
  return { isIntersecting, boundingClientRect: { bottom } as DOMRectReadOnly, rootBounds: { top: 0 } as DOMRectReadOnly };
}

describe('ScrollPast', () => {
  const original = (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver;

  beforeEach(() => {
    (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = FakeObserver;
    FakeObserver.last = null;
  });

  afterEach(() => {
    (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = original;
  });

  function setup() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    return { host: fixture.componentInstance, observer: FakeObserver.last!, fixture };
  }

  it('emits once after the element was seen and then left through the top', () => {
    const { host, observer } = setup();
    observer.callback([entry(true, 50)]);
    observer.callback([entry(false, -10)]);
    expect(host.count).toBe(1);
    expect(observer.disconnected).toBe(true);
  });

  it('ignores an element never seen, or one leaving through the bottom', () => {
    const { host, observer } = setup();
    observer.callback([entry(false, -10)]); // above a restored scroll position
    observer.callback([entry(true, 50)]);
    observer.callback([entry(false, 900)]); // scrolled back up
    expect(host.count).toBe(0);
  });

  it('does not emit while disabled, and still can once enabled again', () => {
    const { host, observer, fixture } = setup();
    host.enabled.set(false);
    fixture.detectChanges();
    observer.callback([entry(true, 50)]);
    observer.callback([entry(false, -10)]);
    expect(host.count).toBe(0);

    host.enabled.set(true);
    fixture.detectChanges();
    observer.callback([entry(true, 50)]);
    observer.callback([entry(false, -10)]);
    expect(host.count).toBe(1);
  });
});
