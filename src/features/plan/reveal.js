/* Bringing a panel's top into view on the Month page, under the sticky top bar (.top in shell.css). */

const GAP = 12; // space left between the top bar and the panel

/**
 * Scroll the page so el's top sits just under the top bar, unless its header (.acct-h, or the
 * top of el) is already on screen. Smooth, unless the device asks for reduced motion.
 * Does nothing for an element that isn't laid out (hidden, or a test DOM without layout).
 */
export function revealTop(el, win = typeof window === "undefined" ? undefined : window) {
  if (!el || !win || typeof win.scrollTo !== "function") return false;
  const r = el.getBoundingClientRect();
  if (!r.height) return false;
  const bar = win.document.querySelector(".top");
  const under = bar ? bar.getBoundingClientRect().bottom : 0;
  const head = el.querySelector(".acct-h");
  const headBottom = head ? head.getBoundingClientRect().bottom : r.top;
  if (r.top >= under && headBottom <= win.innerHeight) return false; // its top is already in sight
  const still = win.matchMedia ? win.matchMedia("(prefers-reduced-motion: reduce)").matches : false;
  win.scrollTo({ top: Math.max(0, win.scrollY + r.top - under - GAP), behavior: still ? "auto" : "smooth" });
  return true;
}
