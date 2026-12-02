/**
 * Reference-counted body scroll lock. Several overlapping overlays (the startup
 * modal, the theme chooser, dialogs) may lock scrolling at once; counting locks
 * means the original overflow is captured once and only restored when the last
 * lock releases, so no overlay clobbers another's restore value.
 */
let count = 0;
let original = "";

/** Lock body scroll; returns an idempotent unlock function. */
export function lockBodyScroll(): () => void {
  if (count === 0) {
    original = document.body.style.overflow;
    document.body.style.overflow = "hidden";
  }
  count += 1;

  let released = false;
  return () => {
    if (released) return;
    released = true;
    count -= 1;
    if (count === 0) document.body.style.overflow = original;
  };
}
