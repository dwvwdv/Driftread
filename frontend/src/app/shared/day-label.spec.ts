import { dayLabel } from './day-label';

describe('dayLabel', () => {
  const now = new Date(2026, 11, 22, 9, 0);

  it('names today and yesterday by local calendar day', () => {
    expect(dayLabel(new Date(2026, 11, 22, 0, 1).toISOString(), now)).toBe('今天');
    expect(dayLabel(new Date(2026, 11, 21, 23, 59).toISOString(), now)).toBe('昨天');
  });

  it('uses the date for older days, with the year only when it differs', () => {
    expect(dayLabel(new Date(2026, 2, 3, 12).toISOString(), now)).toBe('3 月 3 日');
    expect(dayLabel(new Date(2025, 11, 31, 12).toISOString(), now)).toBe('2025 年 12 月 31 日');
  });

  it('is null without a usable time', () => {
    expect(dayLabel(null, now)).toBeNull();
    expect(dayLabel('not a date', now)).toBeNull();
  });
});
