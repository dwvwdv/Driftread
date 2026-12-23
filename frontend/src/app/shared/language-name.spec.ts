import { languageName, LanguageNamePipe } from './language-name';

describe('languageName', () => {
  it('names stored codes in Traditional Chinese', () => {
    expect(languageName('en')).toBe('英文');
    expect(languageName('zh')).toBe('中文');
    expect(languageName('ja')).toBe('日文');
  });

  it('keeps empty, unknown and malformed values readable', () => {
    expect(languageName(null)).toBe('');
    expect(languageName('')).toBe('');
    expect(languageName('qqq')).toBe('qqq');
    expect(languageName('not a tag')).toBe('not a tag');
    expect(new LanguageNamePipe().transform('en')).toBe('英文');
  });
});
