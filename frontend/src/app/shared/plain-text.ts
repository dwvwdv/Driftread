import { Pipe, PipeTransform } from '@angular/core';
import { stripHtml } from './html';

/**
 * Feed text shown as text: a source description stored before the parser
 * flattened it can still hold tags or escaped entities ("News &amp; notes",
 * "<p>…</p>"), which interpolation printed verbatim. Same rules as
 * stripHtml; the result is still bound by interpolation, never [innerHTML].
 */
@Pipe({ name: 'plainText' })
export class PlainTextPipe implements PipeTransform {
  transform(value: string | null | undefined): string {
    return stripHtml(value);
  }
}
