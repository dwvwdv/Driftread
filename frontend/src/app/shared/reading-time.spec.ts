import { readingMinutes } from './reading-time';

describe('readingMinutes', () => {
  it('counts Chinese per character', () => {
    expect(readingMinutes('<p>' + '字'.repeat(1200) + '</p>')).toBe(3);
  });

  it('counts other text per word', () => {
    expect(readingMinutes(Array(660).fill('word').join(' '))).toBe(3);
  });

  it('mixes both and rounds up to at least a minute', () => {
    expect(readingMinutes('短短一句 hello')).toBe(1);
    expect(readingMinutes('字'.repeat(400) + ' ' + Array(220).fill('w').join(' '))).toBe(2);
  });

  it('is null without text', () => {
    expect(readingMinutes(null)).toBeNull();
    expect(readingMinutes('<img src="x">')).toBeNull();
    expect(readingMinutes('   ')).toBeNull();
  });
});
