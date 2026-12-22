import { TestBed } from '@angular/core/testing';
import { ReaderTextSizeService } from './reader-text-size';

describe('ReaderTextSizeService', () => {
  const KEY = 'driftread_reader_text_scale';

  function create(): ReaderTextSizeService {
    TestBed.resetTestingModule();
    return TestBed.inject(ReaderTextSizeService);
  }

  beforeEach(() => localStorage.removeItem(KEY));
  afterEach(() => localStorage.removeItem(KEY));

  it('starts at the design size and steps within bounds', () => {
    const size = create();
    expect(size.scale()).toBe(1);
    size.shrink();
    expect(size.scale()).toBe(0.9);
    expect(size.canShrink()).toBe(false);
    size.shrink();
    expect(size.scale()).toBe(0.9);
    size.grow();
    size.grow();
    size.grow();
    expect(size.scale()).toBe(1.3);
    expect(size.canGrow()).toBe(false);
    size.grow();
    expect(size.scale()).toBe(1.3);
  });

  it('remembers the choice and forgets it at the default size', () => {
    const size = create();
    size.grow();
    expect(localStorage.getItem(KEY)).toBe('1.15');
    expect(create().scale()).toBe(1.15);
    size.shrink();
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('ignores a stored value that is not one of the steps', () => {
    localStorage.setItem(KEY, '7');
    expect(create().scale()).toBe(1);
    localStorage.setItem(KEY, 'big');
    expect(create().scale()).toBe(1);
  });

  it('switches the column to 黑體 and remembers it', () => {
    localStorage.removeItem('driftread_reader_font');
    const size = create();
    expect(size.sans()).toBe(false);
    expect(size.fontFamily()).toBeNull();
    size.toggleFont();
    expect(size.fontFamily()).toBe('var(--font-sans)');
    expect(create().sans()).toBe(true);
    size.toggleFont();
    expect(localStorage.getItem('driftread_reader_font')).toBeNull();
    expect(create().sans()).toBe(false);
  });
});
