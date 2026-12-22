import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ObContentLinks, decorate } from './content-links';

describe('decorate', () => {
  it('resolves relative media and links against the article address', () => {
    const root = document.createElement('div');
    root.innerHTML =
      '<img src="/images/a.png"><img src="b.png"><img src="//cdn.example/c.png"><img src="data:image/png;base64,AA">' +
      '<video poster="poster.jpg"><source src="clip.mp4"></video>' +
      '<a href="../other/">rel</a><a href="#fn1">fn</a><a href="mailto:x@example.com">mail</a>';
    decorate(root, 'https://blog.example/2024/05/post/');
    expect(Array.from(root.querySelectorAll('img')).map((i) => i.getAttribute('src'))).toEqual([
      'https://blog.example/images/a.png',
      'https://blog.example/2024/05/post/b.png',
      'https://cdn.example/c.png',
      'data:image/png;base64,AA',
    ]);
    expect(root.querySelector('video')!.getAttribute('poster')).toBe('https://blog.example/2024/05/post/poster.jpg');
    expect(root.querySelector('source')!.getAttribute('src')).toBe('https://blog.example/2024/05/post/clip.mp4');
    const [rel, fn, mail] = Array.from(root.querySelectorAll('a'));
    expect(rel.getAttribute('href')).toBe('https://blog.example/2024/05/other/');
    expect(rel.getAttribute('target')).toBe('_blank');
    expect(fn.getAttribute('href')).toBe('#fn1');
    expect(mail.getAttribute('href')).toBe('mailto:x@example.com');
  });

  it('resolves relative srcset candidates and keeps their descriptors', () => {
    const root = document.createElement('div');
    root.innerHTML = '<img src="/a.png" srcset="/a-1x.png 1x, https://cdn.example/a-2x.png 2x, a-wide.png 800w">';
    decorate(root, 'https://blog.example/post/');
    expect(root.querySelector('img')!.getAttribute('srcset')).toBe(
      'https://blog.example/a-1x.png 1x, https://cdn.example/a-2x.png 2x, https://blog.example/post/a-wide.png 800w',
    );
  });

  it('leaves relative addresses alone without an http(s) base', () => {
    const root = document.createElement('div');
    root.innerHTML = '<img src="/a.png">';
    decorate(root, 'javascript:alert(1)');
    decorate(root, 'not a url');
    decorate(root, null);
    expect(root.querySelector('img')!.getAttribute('src')).toBe('/a.png');
  });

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
