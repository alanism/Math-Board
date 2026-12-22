// Numbers you can push: drag an amount sideways (or a handle on the engine's picture) and it
// steps up or down. The step suits the number: 4 servings move by 1, 300 g by 10, 2.4 m by 0.1,
// $3.89 by a cent. A positive amount never reaches 0 (you can't scale from 0 servings), and only
// plain numbers move this way: "3/4" or "1 1/2" are left for typing.

export interface Scrubbable {
  value: number;
  decimals: number; // as written, so 2.40 stays 2.40
  step: number;
}

const PLAIN = /^\s*(-?)(\d*)(?:\.(\d+))?\s*$/;

export function scrubbable(text: string): Scrubbable | null {
  const m = PLAIN.exec(text);
  if (!m || (!m[2] && !m[3])) return null;
  const decimals = m[3]?.length ?? 0;
  if (decimals > 6 || (m[2]?.length ?? 0) > 12) return null;
  const value = Number(text);
  if (!Number.isFinite(value)) return null;
  const base = 10 ** -decimals;
  const size = Math.abs(value);
  const step = size >= 10 ? Math.max(base, 10 ** (Math.floor(Math.log10(size)) - 1)) : base;
  return { value, decimals, step };
}

/** The value `k` steps away, written the way the original was. */
export function nudged(s: Scrubbable, k: number): string {
  let v = s.value + k * s.step;
  if (s.value > 0 && v <= 0) v = s.value - Math.floor((s.value - s.step / 2) / s.step) * s.step; // the smallest step above 0
  const text = v.toFixed(s.decimals);
  return /^-0(\.0*)?$/.test(text) ? text.slice(1) : text;
}

/** Steps for a drag of `dx` pixels when one step is `px` pixels. */
export const stepsFor = (dx: number, px: number) => Math.round(dx / Math.max(px, 1));
