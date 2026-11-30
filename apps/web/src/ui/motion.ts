// Looseleaf's motion rules, applied to Math Board: things settle once, new ink soaks in, and
// only live things boil. The animations themselves are CSS (styles/app.css, "motion"), timed
// by looseleaf's tokens, so the OS "reduce motion" setting turns all of them off.
//
// The engine's picture and the working re-render after every edit ("Recalculating…" in
// between). An entrance must not replay on each keystroke, so each one plays once per key
// per session: on opening a problem, on stepping to another picture, or when the problem's
// shape changes, never when a number changes.

const played = new Set<string>();

/** A ref callback: the first time `key` is seen, run `prepare` and (re)start the element's
 *  entrance by adding the "play" class. */
export function playOnce(key: string, prepare?: (el: HTMLElement) => void) {
  return (el: HTMLElement | null) => {
    if (!el || played.has(key)) return;
    played.add(key);
    prepare?.(el);
    el.classList.remove("play");
    void el.getBoundingClientRect(); // a reflow, so a reused element starts its animations again
    el.classList.add("play");
  };
}

/** For tests: forget what has played. */
export const resetPlayed = () => played.clear();

const SHAPES = "rect, line, circle, ellipse, path, polyline, polygon";
const STEP_MS = 45; // between one mark and the next
const MAX_STAGGER = 16; // marks after this start together, so big grids don't crawl

/** Draw-on for the engine's picture: outlines draw along their length in reading order, fills
 *  soak in behind them, then the labels. Dashed outlines keep their dashes and fade in. */
export function markDrawOn(host: HTMLElement) {
  let n = 0;
  for (const s of host.querySelectorAll<SVGGeometryElement>(SHAPES)) {
    if (s.closest("defs, pattern, marker, clipPath, mask")) continue;
    const dashed = s.hasAttribute("stroke-dasharray");
    if (!dashed) s.setAttribute("pathLength", "1"); // so a dash of 1 is the whole outline
    s.setAttribute("data-draw", dashed ? "fade" : "stroke");
    s.style.setProperty("--d", String(Math.min(n++, MAX_STAGGER) * STEP_MS));
  }
  for (const t of host.querySelectorAll<SVGTextElement>("text")) {
    t.setAttribute("data-draw", "text");
    t.style.setProperty("--d", String(Math.min(n, MAX_STAGGER) * STEP_MS + 260));
  }
}
