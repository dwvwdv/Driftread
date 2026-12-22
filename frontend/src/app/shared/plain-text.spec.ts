import { PlainTextPipe } from './plain-text';

describe('PlainTextPipe', () => {
  it('flattens tags and entities into text', () => {
    const pipe = new PlainTextPipe();
    expect(pipe.transform('<p>News &amp; <b>notes</b></p>')).toBe('News & notes');
    expect(pipe.transform('Use &lt;p&gt; tags')).toBe('Use <p> tags');
    expect(pipe.transform(null)).toBe('');
  });
});
