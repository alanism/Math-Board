// The user's own drawing for a problem: ink strokes, straight constructions, and labels.
// A label can carry free text, or be tied to a known (its number shows on the drawing and
// can be edited there) or to the unknown "?". A label anchored to a mark moves with it.
// Everything here is pure geometry so it can be tested without a browser.

export type InkTool = "pen" | "highlighter" | "line" | "rect" | "circle";
export type InkColor = "ink" | "you" | "marker" | "grass" | "hi";

export interface Stroke {
  id: string;
  tool: InkTool;
  color: InkColor;
  width: number; // world units
  points: number[]; // x0, y0, x1, y1, ... (line/rect/circle use the first and last point)
}

export interface SketchLabel {
  id: string;
  x: number;
  y: number;
  ref?: string; // a known id, or "?" for the unknown
  text?: string; // free text when there is no ref
  anchor?: string; // stroke id it points at
}

export interface Sketch {
  strokes: Stroke[];
  labels: SketchLabel[];
}

export const EMPTY_SKETCH: Sketch = { strokes: [], labels: [] };
export const MAX_STROKES = 2000;
export const MAX_POINTS = 4000; // per stroke, x and y counted as one point
export const UNKNOWN_REF = "?";

export interface View {
  x: number; // screen offset of world origin
  y: number;
  s: number; // scale
}

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

// ---- conversions ----------------------------------------------------------------

export const toWorld = (v: View, sx: number, sy: number) => ({ x: (sx - v.x) / v.s, y: (sy - v.y) / v.s });

/** Zoom by `factor` keeping the screen point (sx, sy) fixed. */
export function zoomAt(v: View, sx: number, sy: number, factor: number): View {
  const s = Math.min(8, Math.max(0.2, v.s * factor));
  const k = s / v.s;
  return { s, x: sx - (sx - v.x) * k, y: sy - (sy - v.y) * k };
}

// ---- shapes ---------------------------------------------------------------------

/** Outline points for a straight construction, so hit tests and boxes treat all marks alike. */
export function outline(st: Stroke): number[] {
  const p = st.points;
  if (st.tool === "pen" || st.tool === "highlighter" || p.length < 4) return p;
  const [x0, y0] = [p[0], p[1]];
  const [x1, y1] = [p[p.length - 2], p[p.length - 1]];
  if (st.tool === "line") return [x0, y0, x1, y1];
  if (st.tool === "rect") return [x0, y0, x1, y0, x1, y1, x0, y1, x0, y0];
  // circle: centre at the first point, radius to the last
  const r = Math.hypot(x1 - x0, y1 - y0);
  const out: number[] = [];
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    out.push(x0 + r * Math.cos(a), y0 + r * Math.sin(a));
  }
  return out;
}

const r1 = (n: number) => Math.round(n * 10) / 10;

/** SVG path data: smooth quadratic curves through ink points, exact geometry for constructions. */
export function pathData(st: Stroke): string {
  const p = st.tool === "pen" || st.tool === "highlighter" ? st.points : outline(st);
  if (p.length < 2) return "";
  if (p.length < 6 || (st.tool !== "pen" && st.tool !== "highlighter")) {
    let d = `M${r1(p[0])} ${r1(p[1])}`;
    for (let i = 2; i < p.length; i += 2) d += ` L${r1(p[i])} ${r1(p[i + 1])}`;
    if (p.length === 2) d += ` L${r1(p[0] + 0.01)} ${r1(p[1])}`; // a dot
    return d;
  }
  let d = `M${r1(p[0])} ${r1(p[1])}`;
  for (let i = 2; i < p.length - 2; i += 2) {
    const mx = (p[i] + p[i + 2]) / 2;
    const my = (p[i + 1] + p[i + 3]) / 2;
    d += ` Q${r1(p[i])} ${r1(p[i + 1])} ${r1(mx)} ${r1(my)}`;
  }
  d += ` L${r1(p[p.length - 2])} ${r1(p[p.length - 1])}`;
  return d;
}

/** Drop points closer than `min` to the previous kept point; always keep the last. */
export function decimate(points: number[], min: number): number[] {
  if (points.length <= 4) return points.slice();
  const out = [points[0], points[1]];
  for (let i = 2; i < points.length - 2; i += 2) {
    if (Math.hypot(points[i] - out[out.length - 2], points[i + 1] - out[out.length - 1]) >= min) {
      out.push(points[i], points[i + 1]);
    }
  }
  out.push(points[points.length - 2], points[points.length - 1]);
  return out;
}

// ---- hit testing ----------------------------------------------------------------

export function closestOnSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  const x = ax + t * dx;
  const y = ay + t * dy;
  return { x, y, d: Math.hypot(px - x, py - y) };
}

export function closestOnStroke(st: Stroke, px: number, py: number) {
  const p = outline(st);
  if (p.length === 2) return { x: p[0], y: p[1], d: Math.hypot(px - p[0], py - p[1]) };
  let best = { x: p[0], y: p[1], d: Infinity };
  for (let i = 0; i + 3 < p.length; i += 2) {
    const c = closestOnSegment(px, py, p[i], p[i + 1], p[i + 2], p[i + 3]);
    if (c.d < best.d) best = c;
  }
  return best;
}

/** Topmost stroke within `tol` world units of the point. */
export function hitStroke(strokes: Stroke[], x: number, y: number, tol: number): Stroke | undefined {
  for (let i = strokes.length - 1; i >= 0; i--) {
    const st = strokes[i];
    if (closestOnStroke(st, x, y).d <= tol + st.width / 2) return st;
  }
  return undefined;
}

export function bbox(sketch: Sketch): Box | null {
  let b: Box | null = null;
  const add = (x: number, y: number) => {
    b = b ? { x0: Math.min(b.x0, x), y0: Math.min(b.y0, y), x1: Math.max(b.x1, x), y1: Math.max(b.y1, y) } : { x0: x, y0: y, x1: x, y1: y };
  };
  for (const st of sketch.strokes) {
    const p = outline(st);
    for (let i = 0; i + 1 < p.length; i += 2) add(p[i], p[i + 1]);
  }
  for (const l of sketch.labels) {
    add(l.x, l.y);
    add(l.x + 140, l.y + 30); // approximate label size
  }
  return b;
}

/** A view that shows all the work in a w × h viewport. */
export function fitView(sketch: Sketch, w: number, h: number, pad = 32): View {
  const b = bbox(sketch);
  if (!b) return { x: 0, y: 0, s: 1 };
  const bw = Math.max(b.x1 - b.x0, 1);
  const bh = Math.max(b.y1 - b.y0, 1);
  const s = Math.min(4, Math.max(0.2, Math.min((w - pad * 2) / bw, (h - pad * 2) / bh)));
  return { s, x: (w - bw * s) / 2 - b.x0 * s, y: (h - bh * s) / 2 - b.y0 * s };
}

// ---- edits (all return a new sketch) ---------------------------------------------

export function addStroke(sk: Sketch, st: Stroke): Sketch {
  if (sk.strokes.length >= MAX_STROKES) return sk;
  return { ...sk, strokes: [...sk.strokes, st] };
}

/** Erasing a mark also removes the labels that point at it. */
export function eraseStroke(sk: Sketch, id: string): Sketch {
  return { strokes: sk.strokes.filter((s) => s.id !== id), labels: sk.labels.filter((l) => l.anchor !== id) };
}

/** Moving a mark carries its anchored labels along. */
export function moveStroke(sk: Sketch, id: string, dx: number, dy: number): Sketch {
  return {
    strokes: sk.strokes.map((s) => (s.id === id ? { ...s, points: s.points.map((v, i) => v + (i % 2 ? dy : dx)) } : s)),
    labels: sk.labels.map((l) => (l.anchor === id ? { ...l, x: l.x + dx, y: l.y + dy } : l)),
  };
}

export function upsertLabel(sk: Sketch, label: SketchLabel): Sketch {
  const exists = sk.labels.some((l) => l.id === label.id);
  return { ...sk, labels: exists ? sk.labels.map((l) => (l.id === label.id ? label : l)) : [...sk.labels, label] };
}

export function removeLabel(sk: Sketch, id: string): Sketch {
  return { ...sk, labels: sk.labels.filter((l) => l.id !== id) };
}

/** Labels pointing at a known that no longer exists fall back to plain text. */
export function reconcile(sk: Sketch, knownIds: string[]): Sketch {
  const ids = new Set(knownIds);
  let changed = false;
  const labels = sk.labels.map((l) => {
    if (l.ref && l.ref !== UNKNOWN_REF && !ids.has(l.ref)) {
      changed = true;
      return { ...l, ref: undefined, text: l.text ?? "?" };
    }
    return l;
  });
  return changed ? { ...sk, labels } : sk;
}

// ---- import validation ----------------------------------------------------------

const TOOLS = new Set<InkTool>(["pen", "highlighter", "line", "rect", "circle"]);
const COLORS = new Set<InkColor>(["ink", "you", "marker", "grass", "hi"]);
const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

/** Keep only well-formed marks and labels from an untrusted file. */
export function sanitizeSketch(raw: unknown): Sketch {
  if (!raw || typeof raw !== "object") return EMPTY_SKETCH;
  const r = raw as Partial<Sketch>;
  const strokes = (Array.isArray(r.strokes) ? r.strokes : [])
    .filter(
      (s): s is Stroke =>
        !!s && typeof s.id === "string" && TOOLS.has(s.tool) && COLORS.has(s.color) && finite(s.width) &&
        Array.isArray(s.points) && s.points.length >= 2 && s.points.length % 2 === 0 &&
        s.points.length <= MAX_POINTS * 2 && s.points.every(finite),
    )
    .slice(0, MAX_STROKES)
    .map((s) => ({ id: s.id, tool: s.tool, color: s.color, width: Math.min(Math.max(s.width, 0.5), 60), points: s.points }));
  const labels = (Array.isArray(r.labels) ? r.labels : [])
    .filter((l): l is SketchLabel => !!l && typeof l.id === "string" && finite(l.x) && finite(l.y))
    .slice(0, 500)
    .map((l) => ({
      id: l.id,
      x: l.x,
      y: l.y,
      ref: typeof l.ref === "string" ? l.ref.slice(0, 64) : undefined,
      text: typeof l.text === "string" ? l.text.slice(0, 200) : undefined,
      anchor: typeof l.anchor === "string" ? l.anchor : undefined,
    }));
  return { strokes, labels };
}
