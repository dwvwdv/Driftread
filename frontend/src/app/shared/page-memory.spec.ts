import { PageMemory } from './page-memory';

describe('PageMemory', () => {
  afterEach(() => vi.useRealTimers());

  it('returns the value only for the same key and reader', () => {
    const memory = new PageMemory<number>(1000);
    memory.remember('a', 'user-1', 1);
    expect(memory.restore('a', 'user-1')).toBe(1);
    expect(memory.restore('b', 'user-1')).toBeNull();
    expect(memory.restore('a', 'user-2')).toBeNull();
    expect(memory.restore('a', null)).toBeNull();
  });

  it('keeps only the latest entry', () => {
    const memory = new PageMemory<number>(1000);
    memory.remember('a', null, 1);
    memory.remember('b', null, 2);
    expect(memory.restore('a', null)).toBeNull();
    expect(memory.restore('b', null)).toBe(2);
  });

  it('forgets the value once it is older than its lifetime', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-22T00:00:00Z'));
    const memory = new PageMemory<number>(10 * 60 * 1000);
    memory.remember('a', null, 1);
    vi.setSystemTime(new Date('2026-12-22T00:09:59Z'));
    expect(memory.restore('a', null)).toBe(1);
    vi.setSystemTime(new Date('2026-12-22T00:10:01Z'));
    expect(memory.restore('a', null)).toBeNull();
  });
});
