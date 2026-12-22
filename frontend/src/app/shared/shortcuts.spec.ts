import { ignoreShortcut } from './shortcuts';

function keydown(init: KeyboardEventInit, target?: EventTarget): KeyboardEvent {
  const event = new KeyboardEvent('keydown', init);
  if (target) Object.defineProperty(event, 'target', { value: target });
  return event;
}

describe('ignoreShortcut', () => {
  afterEach(() => document.querySelectorAll('.test-overlay').forEach((el) => el.remove()));

  it('lets a plain key through', () => {
    expect(ignoreShortcut(keydown({ key: 'j' }), document)).toBe(false);
  });

  it('ignores modifiers and handled events', () => {
    expect(ignoreShortcut(keydown({ key: 'j', ctrlKey: true }), document)).toBe(true);
    expect(ignoreShortcut(keydown({ key: 'j', metaKey: true }), document)).toBe(true);
    expect(ignoreShortcut(keydown({ key: 'j', altKey: true }), document)).toBe(true);
    const handled = keydown({ key: 'j', cancelable: true });
    handled.preventDefault();
    expect(ignoreShortcut(handled, document)).toBe(true);
  });

  it('ignores typing in fields', () => {
    expect(ignoreShortcut(keydown({ key: 'j' }, document.createElement('input')), document)).toBe(true);
    expect(ignoreShortcut(keydown({ key: 'j' }, document.createElement('textarea')), document)).toBe(true);
    expect(ignoreShortcut(keydown({ key: 'j' }, document.createElement('select')), document)).toBe(true);
  });

  it('stays on while only a toast pane is open, off while a modal backdrop is', () => {
    const pane = document.createElement('div');
    pane.className = 'cdk-overlay-pane test-overlay';
    document.body.appendChild(pane);
    expect(ignoreShortcut(keydown({ key: 'j' }), document)).toBe(false);

    const backdrop = document.createElement('div');
    backdrop.className = 'cdk-overlay-backdrop test-overlay';
    document.body.appendChild(backdrop);
    expect(ignoreShortcut(keydown({ key: 'j' }), document)).toBe(true);
  });
});
