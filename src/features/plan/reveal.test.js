// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { revealTop } from "./reveal";

/* jsdom has no layout: give elements the boxes a laid-out page would have. */
const box = (el, top, height) => { el.getBoundingClientRect = () => ({ top, bottom: top + height, height }); };

const setup = ({ panelTop, headHeight = 70, scrollY = 0, innerHeight = 800, reduced = false, bar = true }) => {
  document.body.innerHTML = (bar ? '<header class="top"></header>' : "") + '<section class="acctd"><div class="acct-h"></div></section>';
  if (bar) box(document.querySelector(".top"), 0, 56);
  const el = document.querySelector(".acctd");
  box(el, panelTop, 1200);
  box(el.querySelector(".acct-h"), panelTop, headHeight);
  const win = {
    document, innerHeight, scrollY, scrollTo: vi.fn(),
    matchMedia: (q) => ({ matches: reduced && q.includes("reduce") }),
  };
  return { el, win };
};

afterEach(() => { document.body.innerHTML = ""; });

describe("revealTop: an account's panel when it's picked", () => {
  it("leaves the page alone when the panel's header is already in sight", () => {
    const { el, win } = setup({ panelTop: 380 });
    expect(revealTop(el, win)).toBe(false);
    expect(win.scrollTo).not.toHaveBeenCalled();
  });

  it("scrolls back up to the panel's top when the page is scrolled past it", () => {
    const { el, win } = setup({ panelTop: -900, scrollY: 1300 });
    expect(revealTop(el, win)).toBe(true);
    // 1300 − 900 = 400 down the page; it lands 12px under the 56px top bar
    expect(win.scrollTo).toHaveBeenCalledWith({ top: 400 - 56 - 12, behavior: "smooth" });
  });

  it("scrolls when the top is hidden under the sticky top bar", () => {
    const { el, win } = setup({ panelTop: 30, scrollY: 500 });
    expect(revealTop(el, win)).toBe(true);
    expect(win.scrollTo).toHaveBeenCalledWith({ top: 500 + 30 - 56 - 12, behavior: "smooth" });
  });

  it("scrolls down when the panel's header is below the bottom of the screen", () => {
    const { el, win } = setup({ panelTop: 760, innerHeight: 800 });
    expect(revealTop(el, win)).toBe(true);
    expect(win.scrollTo).toHaveBeenCalledWith({ top: 760 - 56 - 12, behavior: "smooth" });
  });

  it("jumps without animation when reduced motion is asked for", () => {
    const { el, win } = setup({ panelTop: -200, scrollY: 600, reduced: true });
    revealTop(el, win);
    expect(win.scrollTo).toHaveBeenCalledWith({ top: 600 - 200 - 56 - 12, behavior: "auto" });
  });

  it("never scrolls above the top of the page, and works without a top bar", () => {
    const { el, win } = setup({ panelTop: -5, scrollY: 0, bar: false });
    revealTop(el, win);
    expect(win.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "smooth" });
  });

  it("does nothing for a panel that isn't laid out, or no panel", () => {
    const { el, win } = setup({ panelTop: 0 });
    box(el, 0, 0);
    expect(revealTop(el, win)).toBe(false);
    expect(revealTop(null, win)).toBe(false);
    expect(win.scrollTo).not.toHaveBeenCalled();
  });
});
