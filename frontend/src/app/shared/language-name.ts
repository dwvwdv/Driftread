import { Pipe, PipeTransform } from '@angular/core';

// Language codes are stored as ISO-639-1 ("en", "zh"); readers see the name in
// Traditional Chinese. Intl.DisplayNames ships with the browser, so there is no
// table to maintain; an unknown or unsupported code stays as the code.
const names: Intl.DisplayNames | null =
  typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function'
    ? new Intl.DisplayNames(['zh-Hant-TW'], { type: 'language' })
    : null;

export function languageName(code: string | null | undefined): string {
  if (!code) return '';
  try {
    const name = names?.of(code);
    return name && name.toLowerCase() !== code.toLowerCase() ? name : code;
  } catch {
    // RangeError for a value that isn't a well-formed language tag.
    return code;
  }
}

@Pipe({ name: 'languageName' })
export class LanguageNamePipe implements PipeTransform {
  transform(value: string | null | undefined): string {
    return languageName(value);
  }
}
