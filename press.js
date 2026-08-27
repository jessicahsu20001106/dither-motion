/*
 * press.js — reusable "pressed" feedback for buttons and CTAs.
 *
 * One delegated set of listeners drives a brief scale / opacity press state on
 * every button on the page, so no per-button animation logic is needed. The
 * visual itself lives in CSS (.is-pressed), which keeps it cheap and lets it
 * honour prefers-reduced-motion.
 *
 * For controls that replace the current view (navigation / commit actions),
 * call  window.pressThen(el, action)  to show the press feedback first and run
 * the action a beat later (~120ms) so the feedback is actually visible.
 */
(function () {
  const PRESS_MS = 140;
  const SELECTOR = 'button, [data-press], .pill-btn, .seg-btn, .color-swatch, .theme-switch';
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  let held = null;

  function press(el) {
    if (!el || el.disabled) return;
    held = el;
    el.classList.add('is-pressed');
  }

  function release() {
    if (!held) return;
    held.classList.remove('is-pressed');
    held = null;
  }

  // Pointer input (mouse / touch / pen).
  document.addEventListener('pointerdown', (e) => {
    if (e.button && e.button !== 0) return; // primary button only
    press(e.target.closest(SELECTOR));
  });
  document.addEventListener('pointerup', release);
  document.addEventListener('pointercancel', release);
  // Slid off the control before releasing — drop the state, like native :active.
  document.addEventListener('pointermove', (e) => {
    if (held && !held.contains(e.target)) release();
  });

  // Keyboard: mirror the press while Enter / Space is held on a focused control.
  document.addEventListener('keydown', (e) => {
    if (e.repeat || (e.key !== 'Enter' && e.key !== ' ')) return;
    if (e.target.matches && e.target.matches(SELECTOR)) press(e.target);
  });
  document.addEventListener('keyup', (e) => {
    if (e.key === 'Enter' || e.key === ' ') release();
  });
  window.addEventListener('blur', release);

  /**
   * Play the press feedback on `el`, then run `action` once it is visible.
   * Use for buttons that navigate or otherwise swap out the current view.
   * With reduced motion requested, the action runs immediately.
   */
  window.pressThen = function pressThen(el, action) {
    if (typeof action !== 'function') return;
    if (reduceMotion.matches || !el) {
      if (el) el.classList.remove('is-pressed');
      action();
      return;
    }
    el.classList.add('is-pressed');
    window.setTimeout(() => {
      el.classList.remove('is-pressed');
      action();
    }, PRESS_MS);
  };
})();
