import { ReadingProgressService } from './reading-progress';

describe('ReadingProgressService', () => {
  let service: ReadingProgressService;

  beforeEach(() => {
    localStorage.clear();
    service = new ReadingProgressService();
  });

  afterEach(() => localStorage.clear());

  it('keeps the place in the middle of an article, per reader', () => {
    service.save('user-1', 'a', 0.4);
    expect(service.get('user-1', 'a')).toBe(0.4);
    expect(service.get('user-2', 'a')).toBeNull();
    expect(service.get(null, 'a')).toBeNull();
  });

  it('ignores the top of an article and forgets a finished one', () => {
    service.save(null, 'a', 0.01);
    expect(service.get(null, 'a')).toBeNull();
    service.save(null, 'a', 0.5);
    service.save(null, 'a', 0.02);
    expect(service.get(null, 'a')).toBe(0.5);
    service.save(null, 'a', 0.97);
    expect(service.get(null, 'a')).toBeNull();
  });

  it('drops the oldest places past its limit', () => {
    vi.useFakeTimers();
    for (let i = 0; i < 201; i++) {
      vi.setSystemTime(1_000 + i);
      service.save(null, `a${i}`, 0.5);
    }
    vi.useRealTimers();
    expect(service.get(null, 'a0')).toBeNull();
    expect(service.get(null, 'a1')).toBe(0.5);
    expect(service.get(null, 'a200')).toBe(0.5);
  });

  it("forgets one reader's places on sign-out and keeps the others'", () => {
    service.save('user-1', 'a', 0.4);
    service.save('user-1', 'b', 0.5);
    service.save('user-2', 'a', 0.6);
    service.forget('user-1');
    expect(service.get('user-1', 'a')).toBeNull();
    expect(service.get('user-1', 'b')).toBeNull();
    expect(service.get('user-2', 'a')).toBe(0.6);
    // Written through, so a reload doesn't bring them back.
    expect(new ReadingProgressService().get('user-1', 'a')).toBeNull();
  });

  it('survives unreadable storage', () => {
    localStorage.setItem('driftread_reading_progress', 'not json');
    expect(service.get(null, 'a')).toBeNull();
    service.save(null, 'a', 0.3);
    expect(service.get(null, 'a')).toBe(0.3);
  });
});
