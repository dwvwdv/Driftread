/**
 * Day heading for a time-ordered list, in the reader's local time:
 * 今天, 昨天, "12 月 3 日" this year, "2025 年 12 月 3 日" otherwise.
 * `null` for a missing or unparsable timestamp.
 */
export function dayLabel(iso: string | null | undefined, now: Date = new Date()): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOf(now) - startOf(date)) / 86_400_000);
  if (days === 0) return '今天';
  if (days === 1) return '昨天';
  const md = `${date.getMonth() + 1} 月 ${date.getDate()} 日`;
  return date.getFullYear() === now.getFullYear() ? md : `${date.getFullYear()} 年 ${md}`;
}
