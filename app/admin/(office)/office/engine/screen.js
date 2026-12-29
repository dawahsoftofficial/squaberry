// Full screen while you play, so Ctrl+W, Ctrl+S and the rest stay in the game instead of reaching the browser.
// In full screen, Chrome and Edge hand those keys over (`navigator.keyboard.lock`); Esc is left out, so one
// press always lets you out. Other browsers get what a page can do by itself: `swallow` stops every shortcut
// it's allowed to, and the browser asks before Ctrl+W closes a game.
const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map((c) => `Key${c}`), digits = [...'0123456789'].map((n) => `Digit${n}`);
const CODES = [...letters, ...digits, ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => `F${n}`), 'ControlLeft', 'ControlRight', 'ShiftLeft', 'ShiftRight', 'AltLeft', 'AltRight', 'Tab', 'Space', 'Enter', 'Backspace', 'Delete', 'Insert', 'Home', 'End', 'PageUp', 'PageDown', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Minus', 'Equal', 'BracketLeft', 'BracketRight', 'Backslash', 'IntlBackslash', 'Semicolon', 'Quote', 'Backquote', 'Comma', 'Period', 'Slash', 'NumpadAdd', 'NumpadSubtract', 'Numpad0'];

/** `playing()`: should this be full screen now? `onChange(on)` runs after it opens or closes, however that happened. */
export function createScreen({ listen, playing, onChange }) {
  let mine = false, asking = false, ctrl = false;
  const page = document.documentElement, on = () => mine && Boolean(document.fullscreenElement);
  const self = {
    /** Left with Esc: don't go back in until the next click on the game. */
    shut: false, get on() { return on(); },
    /** Has to come from a click or a key press. `then` runs once it's open. */
    async open(then) {
      if (asking || document.fullscreenElement || !document.fullscreenEnabled || navigator.userActivation?.isActive === false) return; asking = true; // Shift alone doesn't count as a press
      try { await page.requestFullscreen({ navigationUI: 'hide' }); mine = true; self.shut = false; } catch { asking = false; return; }
      asking = false; if (!playing()) return self.close();
      try { await navigator.keyboard?.lock?.(CODES); } catch { /* not in this browser: `swallow` does what it can */ }
      then?.(); onChange(true);
    },
    close() { if (on()) document.exitFullscreen().catch(() => {}); },
    /** Close it if there's nothing left to play. */
    settle() { if (!playing()) { self.shut = false; self.close(); } },
    /** Keep a browser shortcut from doing anything. Plain keys are left alone, so Tab and Enter still work. */
    swallow(e) { if (e.key !== 'Escape' && (e.ctrlKey || e.metaKey || e.altKey || /^F\d+$/.test(e.key))) e.preventDefault(); },
  };
  listen(document, 'fullscreenchange', () => { if (document.fullscreenElement || !mine) return; mine = false; navigator.keyboard?.unlock?.(); self.shut = playing(); onChange(false); });
  for (const type of ['keydown', 'keyup']) listen(window, type, (e) => { ctrl = e.ctrlKey || e.metaKey; }, { capture: true });
  listen(window, 'blur', () => { ctrl = false; }); listen(window, 'beforeunload', (e) => { if (ctrl && playing()) e.preventDefault(); });
  return self;
}
