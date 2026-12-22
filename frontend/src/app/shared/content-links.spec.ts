import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ObContentLinks, decorate } from './content-links';

describe('decorate', () => {
  it('lazy-loads media and opens external links in a new tab', () => {
    const root = document.createElement('div');
    root.innerHTML =
      '<img src="https://img.example/a.png"><iframe src="https://video.example"></iframe>' +
      '<a href="https://example.com/x">out</a><a href="#note">note</a><a href="/feeds/1">in</a>';
    decorate(root);
    expect(root.querySelector('img')!.getAttribute('loading')).toBe('lazy');
    expect(root.querySelector('img')!.getAttribute('decoding')).toBe('async');
    expect(root.querySelector('iframe')!.getAttribute('loading')).toBe('lazy');
    const [out, note, local] = Array.from(root.querySelectorAll('a'));
    expect(out.getAttribute('target')).toBe('_blank');
    expect(out.getAttribute('rel')).toBe('noopener noreferrer');
    expect(note.hasAttribute('target')).toBe(false);
    expect(local.hasAttribute('target')).toBe(false);
  });
});

@Component({
  imports: [ObContentLinks],
  template: `<div class="prose" [innerHTML]="html()" [obContentLinks]="html()"></div>`,
})
class Host {
  html = signal('<a href="https://a.example">a</a>');
}

describe('ObContentLinks', () => {
  it('re-decorates when the body changes', async () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    await fixture.whenStable();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('a')!.getAttribute('target')).toBe('_blank');

    fixture.componentInstance.html.set('<p><img src="https://b.example/i.png"></p>');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(el.querySelector('img')!.getAttribute('loading')).toBe('lazy');
  });
});
