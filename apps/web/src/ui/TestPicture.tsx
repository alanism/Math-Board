// The picture that came with a question on a UCC assessment, drawn again from the data in the
// results file. It shows what the learner saw: whatever the question asks for stays a "?".
import { Component, type ReactNode } from "react";
import type { TestPicture as Data } from "../model/types";
import { BLUE, Frame, GREEN, INK, MARK, PAD, PAPER, SOFT, Text, W } from "./pictureKit";

const SAND = "var(--ll-sticky-yellow)";
const GRID = "var(--ll-check-rule)";
const HALO = "var(--ll-paper)";

type P = Record<string, unknown>;
type Pt = [number, number];

// ---- reading the data: it comes from a file, so nothing in it is taken on trust ------------

const rec = (v: unknown): P => (v && typeof v === "object" && !Array.isArray(v) ? (v as P) : {});
const list = (v: unknown, max = 60): unknown[] => (Array.isArray(v) ? v.slice(0, max) : []);
const recs = (v: unknown, max = 60): P[] => list(v, max).map(rec);
const str = (v: unknown): string => (v === null || v === undefined ? "?" : String(v).slice(0, 200));
const opt = (v: unknown): string => (v === null || v === undefined ? "" : String(v).slice(0, 200));

class Unreadable extends Error {}
const num = (v: unknown): number => {
  if (typeof v !== "number" || !Number.isFinite(v)) throw new Unreadable();
  return v;
};
const some = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
/** A size to divide by or to scale to. */
const size = (v: unknown): number => {
  const n = num(v);
  if (n <= 0) throw new Unreadable();
  return n;
};
/** How many things to draw: a whole number, and never more than fit. */
const count = (v: unknown, max: number): number => {
  const n = num(v);
  if (n < 0 || n > max || !Number.isInteger(n)) throw new Unreadable();
  return n;
};
const times = <T,>(n: number, fn: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => fn(i));
const show = (n: number): string => {
  const r = Math.round(n * 1000) / 1000;
  return r < 0 ? `−${Math.abs(r)}` : String(r === 0 ? 0 : r);
};
/** Marks from lo to hi, thinned so there are never too many. */
const marks = (lo: number, hi: number, step: number, max = 24): number[] => {
  if (!(hi > lo)) throw new Unreadable();
  let s = step > 0 ? step : (hi - lo) / 5;
  while ((hi - lo) / s > max) s *= 2;
  return times(Math.floor((hi - lo) / s + 1e-6) + 1, (i) => Math.round((Math.ceil(lo / s - 1e-9) * s + i * s) * 1e4) / 1e4).filter((v) => v <= hi + 1e-9);
};
const niceStep = (span: number): number => [1, 2, 5, 10, 20, 25, 50, 100].find((s) => span / s <= 10) ?? Math.ceil(span / 10);

// ---- shared pieces ---------------------------------------------------------------------------

const Line = ({ a, b, w = 1.8, c = INK, dash }: { a: Pt; b: Pt; w?: number; c?: string; dash?: boolean }) => (
  <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={c} strokeWidth={w} strokeDasharray={dash ? "6 5" : undefined} strokeLinecap="round" />
);
const Shape = ({ pts, fill = BLUE, dash, thin }: { pts: Pt[]; fill?: string; dash?: boolean; thin?: boolean }) => (
  <polygon points={pts.map((p) => p.join(",")).join(" ")} fill={fill} fillOpacity={fill === "none" || fill === PAPER ? 1 : 0.55} stroke={INK} strokeWidth={thin ? 1.2 : 1.8} strokeDasharray={dash ? "6 5" : undefined} strokeLinejoin="round" />
);
const Dot = ({ at, c = BLUE, r = 6 }: { at: Pt; c?: string; r?: number }) => <circle cx={at[0]} cy={at[1]} r={r} fill={c} stroke={INK} strokeWidth={1.4} />;
const Box = ({ x, y, w, h, fill = PAPER, dash }: { x: number; y: number; w: number; h: number; fill?: string; dash?: boolean }) => (
  <rect x={x} y={y} width={Math.max(w, 0)} height={Math.max(h, 0)} fill={fill} stroke={INK} strokeWidth={1.3} strokeDasharray={dash ? "5 4" : undefined} />
);
const Label = ({ at, children, anchor = "middle", size = 15, fill }: { at: Pt; children: ReactNode; anchor?: "start" | "middle" | "end"; size?: number; fill?: string }) => (
  <Text x={at[0]} y={at[1]} anchor={anchor} size={size} fill={fill ?? (children === "?" ? MARK : INK)} halo={HALO}>{children}</Text>
);
const NotToScale = ({ y }: { y: number }) => <Text x={W - PAD} y={y} size={13} fill={SOFT} anchor="end">not drawn to scale</Text>;

/** A line of text broken at spaces, so nothing runs off the paper. */
function wrap(text: string, max: number): string[] {
  const out: string[] = [];
  let cur = "";
  for (const word of text.split(" ")) {
    if (cur && `${cur} ${word}`.length > max) {
      out.push(cur);
      cur = word;
    } else cur = cur ? `${cur} ${word}` : word;
  }
  return cur ? [...out, cur] : out;
}

type Draw = (p: P, title: string) => ReactNode;

function card(heading: string, items: string[], title: string): ReactNode {
  const lines = items.flatMap((t) => wrap(t, 54));
  const top = heading ? 44 : 20;
  return (
    <Frame h={top + lines.length * 28 + 14} title={title}>
      <Box x={PAD} y={4} w={W - PAD * 2} h={top + lines.length * 28 + 4} />
      {heading && <Text x={PAD + 14} y={28} size={13} fill={SOFT}>{heading}</Text>}
      {lines.map((t, i) => <Text key={i} x={PAD + 14} y={top + 16 + i * 28} size={17}>{t}</Text>)}
    </Frame>
  );
}

function table(rows: string[][], title: string, opts: { caption?: string; sideHead?: boolean; topHead?: boolean } = {}): ReactNode {
  const cols = Math.max(1, ...rows.map((r) => r.length));
  const side = opts.sideHead ? Math.min(180, 24 + Math.max(...rows.map((r) => (r[0] ?? "").length)) * 8.5) : 0;
  const cw = Math.min(150, (W - PAD * 2 - side) / Math.max(1, cols - (side ? 1 : 0)));
  const top = opts.caption ? 34 : 8;
  const long = Math.max(...rows.flat().map((t) => t.length)) * 8.5 > cw * 1.6 ? 13 : 15;
  return (
    <Frame h={top + rows.length * 38 + 10} title={title}>
      {opts.caption && <Text x={PAD} y={22}>{opts.caption}</Text>}
      {rows.map((r, i) =>
        times(cols, (j) => {
          const w = side && j === 0 ? side : cw;
          const x = PAD + (side ? (j === 0 ? 0 : side + (j - 1) * cw) : j * cw);
          const t = r[j] ?? "";
          const lines = wrap(t, Math.max(4, Math.floor(w / (long * 0.52)))).slice(0, 2);
          const head = (opts.topHead && i === 0) || (side > 0 && j === 0);
          return (
            <g key={`${i}-${j}`}>
              <Box x={x} y={top + i * 38} w={w} h={38} fill={head ? SAND : PAPER} />
              {lines.map((l, k) => <Label key={k} at={[x + w / 2, top + i * 38 + (lines.length > 1 ? 16 + k * 15 : 24)]} size={lines.length > 1 ? 12 : long}>{l}</Label>)}
            </g>
          );
        }),
      )}
    </Frame>
  );
}

// ---- graphs on two axes ------------------------------------------------------------------------

interface XY {
  x: [number, number];
  y: [number, number];
  step?: [number, number];
  names?: [string, string];
  equal?: boolean;
  curves?: { f: (x: number) => number; label?: string; tone?: string; dash?: boolean }[];
  points?: { x: number; y: number; label?: string; tone?: string }[];
  shapes?: { pts: { x: number; y: number; label?: string; tone?: string }[]; image?: boolean }[];
  segments?: { a: Pt; b: Pt; dash?: boolean; label?: string }[];
  words?: { x: number; y: number; text: string }[];
  notes?: string[];
}
const TONES: Record<string, string> = { primary: BLUE, secondary: MARK, tertiary: GREEN, muted: SOFT, image: MARK };

function graph(g: XY, title: string): ReactNode {
  const [x0, x1] = g.x;
  const [y0, y1] = g.y;
  if (!(x1 > x0 && y1 > y0)) throw new Unreadable();
  const maxW = W - 90;
  const unit = g.equal ? Math.min(maxW / (x1 - x0), 380 / (y1 - y0)) : 0;
  const gw = unit ? unit * (x1 - x0) : maxW;
  const gh = unit ? unit * (y1 - y0) : 260;
  const left = 58 + (maxW - gw) / 2;
  const top = 30;
  const X = (v: number) => left + ((v - x0) / (x1 - x0)) * gw;
  const Y = (v: number) => top + gh - ((v - y0) / (y1 - y0)) * gh;
  const ax = X(Math.min(x1, Math.max(x0, 0)));
  const ay = Y(Math.min(y1, Math.max(y0, 0)));
  const xs = marks(x0, x1, g.step?.[0] ?? niceStep(x1 - x0));
  const ys = marks(y0, y1, g.step?.[1] ?? niceStep(y1 - y0));
  const notes = (g.notes ?? []).flatMap((n) => wrap(n, 60));
  const path = (f: (x: number) => number) => {
    let d = "";
    let pen = false;
    for (let i = 0; i <= 160; i++) {
      const vx = x0 + ((x1 - x0) * i) / 160;
      const vy = f(vx);
      const inside = Number.isFinite(vy) && vy >= y0 - 1e-9 && vy <= y1 + 1e-9;
      if (inside) d += `${pen ? "L" : "M"}${X(vx).toFixed(1)} ${Y(vy).toFixed(1)}`;
      pen = inside;
    }
    return d;
  };
  // Labels go where nothing else is: the nearest free spot around their point.
  const all = [...(g.points ?? []), ...(g.shapes ?? []).flatMap((s) => s.pts)];
  const taken: [number, number, number, number][] = [
    ...all.map((p): [number, number, number, number] => [X(p.x) - 6, Y(p.y) - 6, X(p.x) + 6, Y(p.y) + 6]),
    ...xs.filter((v) => v !== 0).map((v): [number, number, number, number] => [X(v) - 9, ay + 4, X(v) + 9, ay + 20]),
    ...ys.filter((v) => v !== 0).map((v): [number, number, number, number] => [ax - 26, Y(v) - 8, ax - 4, Y(v) + 8]),
  ];
  const labels = all.filter((p) => p.label).map((p) => {
    const w = p.label!.length * 8 + 4;
    const spots = ([[1, -1], [-1, -1], [1, 1], [-1, 1], [0, -1.4], [0, 1.5], [1.4, 0], [-1.4, 0], [1, -2.6], [-1, -2.6], [1, 2.6], [-1, 2.6]] as Pt[]).map(([dx, dy]) => {
      const cx = X(p.x) + dx * 8 + (dx === 0 ? 0 : (Math.sign(dx) * w) / 2);
      const cy = Y(p.y) + dy * 14;
      return [cx - w / 2, cy - 9, cx + w / 2, cy + 9] as [number, number, number, number];
    });
    const ok = (b: number[], strict: boolean) => b[0] > 2 && b[2] < W - 2 && b[1] > 0 && b[3] < top + gh + 22 && (!strict || taken.every((t) => b[0] >= t[2] || b[2] <= t[0] || b[1] >= t[3] || b[3] <= t[1]));
    const at = spots.find((b) => ok(b, true)) ?? spots.find((b) => ok(b, false)) ?? spots[0];
    taken.push(at);
    return { text: p.label!, at: [(at[0] + at[2]) / 2, at[3] - 4] as Pt };
  });
  return (
    <Frame h={top + gh + 48 + notes.length * 20} title={title}>
      <rect x={left} y={top} width={gw} height={gh} fill="var(--ll-check)" />
      {xs.map((v) => <line key={`x${v}`} x1={X(v)} x2={X(v)} y1={top} y2={top + gh} stroke={GRID} strokeWidth={0.8} />)}
      {ys.map((v) => <line key={`y${v}`} y1={Y(v)} y2={Y(v)} x1={left} x2={left + gw} stroke={GRID} strokeWidth={0.8} />)}
      <Line a={[left, ay]} b={[left + gw, ay]} />
      <Line a={[ax, top]} b={[ax, top + gh]} />
      {xs.filter((v) => v !== 0 || x0 >= 0).map((v) => <Text key={v} x={X(v)} y={ay + 17} size={12} fill={SOFT} anchor="middle">{show(v)}</Text>)}
      {ys.filter((v) => v !== 0 || y0 > 0).map((v) => <Text key={v} x={ax - 6} y={Y(v) + 4} size={12} fill={SOFT} anchor="end">{show(v)}</Text>)}
      {(g.shapes ?? []).map((s, i) => <Shape key={i} pts={s.pts.map((p) => [X(p.x), Y(p.y)])} fill={s.image ? MARK : BLUE} dash={s.image} />)}
      {(g.segments ?? []).map((s, i) => <Line key={i} a={[X(s.a[0]), Y(s.a[1])]} b={[X(s.b[0]), Y(s.b[1])]} dash={s.dash} w={2} />)}
      {(g.curves ?? []).map((c, i) => <path key={i} d={path(c.f)} fill="none" stroke={TONES[c.tone ?? ""] ?? (i ? MARK : BLUE)} strokeWidth={2.8} strokeDasharray={c.dash ? "7 5" : undefined} />)}
      {(g.curves ?? []).map((c, i) => {
        if (!c.label) return null;
        const end = [...times(41, (k) => x1 - ((x1 - x0) * k) / 40)].find((v) => c.f(v) >= y0 && c.f(v) <= y1);
        return end === undefined ? null : <Label key={`l${i}`} at={[Math.min(X(end), left + gw - 8), Y(c.f(end)) + (i ? 20 : -8)]} anchor="end">{c.label}</Label>;
      })}
      {all.map((p, i) => <Dot key={i} at={[X(p.x), Y(p.y)]} r={5} c={TONES[p.tone ?? ""] ?? INK} />)}
      {(g.words ?? []).map((w, i) => <Label key={i} at={[X(w.x), Y(w.y)]} size={13}>{w.text}</Label>)}
      {labels.map((l, i) => <Label key={i} at={l.at} size={14}>{l.text}</Label>)}
      {g.names?.[0] && <Text x={left + gw / 2} y={top + gh + 38} size={13} fill={SOFT} anchor="middle">{g.names[0]}</Text>}
      {g.names?.[1] && <Text x={left} y={18} size={13} fill={SOFT}>{g.names[1]}</Text>}
      {notes.map((n, i) => <Text key={i} x={PAD} y={top + gh + 60 + i * 20} size={14}>{n}</Text>)}
    </Frame>
  );
}

const pts = (v: unknown): { x: number; y: number; label?: string; tone?: string }[] =>
  list(v).map((q) => (Array.isArray(q) ? { x: num(q[0]), y: num(q[1]) } : { x: num(rec(q).x), y: num(rec(q).y), label: opt(rec(q).label), tone: opt(rec(q).tone) }));
const pair = (v: unknown): Pt => [num(list(v)[0]), num(list(v)[1])];

/** A plane, a scatter, a line or a curve: each test names the parts a little differently. */
function anyGraph(p: P, title: string): ReactNode {
  const points = pts(p.points);
  const curves: XY["curves"] = [];
  for (const l of recs(p.lines, 6)) {
    const [m, b] = [num(l.m), num(l.b)];
    curves.push({ f: (x) => m * x + b, label: opt(l.label) });
  }
  if (p.line === true && points[0]?.x) {
    const m = points[0].y / points[0].x;
    curves.push({ f: (x) => m * x });
  } else if (p.line && typeof p.line === "object") {
    const [m, b] = [num(rec(p.line).m), num(rec(p.line).b)];
    curves.push({ f: (x) => m * x + b });
  }
  for (const c of recs(p.curves, 6)) {
    const [a, b, k] = [num(c.a), num(c.b), some(c.c) ? c.c : 0];
    const f = c.type === "exp" ? (x: number) => a * b ** x : c.type === "quad" ? (x: number) => a * (x - b) ** 2 + k : (x: number) => a * x + b;
    curves.push({ f, label: opt(c.label), tone: opt(c.tone), dash: c.dashed === true });
  }
  const segments: NonNullable<XY["segments"]> = recs(p.segments, 20).map((s) => ({ a: pair(s.from), b: pair(s.to), dash: s.dashed === true }));
  const first = curves[0]?.f;
  if (first)
    for (const t of recs(p.triangles, 4)) {
      const [a, b] = [num(t.x1), num(t.x2)];
      segments.push({ a: [a, first(a)], b: [b, first(a)], dash: true }, { a: [b, first(a)], b: [b, first(b)], dash: true });
    }
  if (some(p.highlight) && first && points[p.highlight]) {
    const h = points[p.highlight];
    segments.push({ a: [h.x, h.y], b: [h.x, first(h.x)], dash: true });
    points[p.highlight] = { ...h, tone: "secondary" };
  }
  const step = some(p.label_step) ? p.label_step : undefined;
  return graph(
    {
      x: [some(p.x_min) ? p.x_min : 0, num(p.x_max)],
      y: [some(p.y_min) ? p.y_min : 0, num(p.y_max)],
      step: step ? [step, step] : some(p.x_step) && some(p.y_step) ? [p.x_step, p.y_step] : undefined,
      names: [opt(p.x_title ?? p.x_label), opt(p.y_title ?? p.y_label)],
      equal: p.kind === "plane" || p.kind === "coordinate_grid" || p.equal_scale === true,
      curves,
      points,
      shapes: recs(p.polygons, 6).map((s) => ({ image: s.tone === "image" || s.tone === "secondary", pts: pts(s.vertices) })),
      segments,
      words: recs(p.labels, 12).map((l) => ({ x: num(l.x), y: num(l.y), text: str(l.text) })),
      notes: list(p.notes, 6).map(str),
    },
    title,
  );
}

// ---- number lines ---------------------------------------------------------------------------

interface LineSpec {
  lo: number;
  hi: number;
  ticks: { at: number; label?: string }[];
  points?: { at: number; label?: string }[];
  jumps?: { from: number; to: number; label: string }[];
  spans?: { from: number | null; to: number | null; open: [boolean, boolean] }[];
  caption?: string;
}
function numberLine(l: LineSpec, title: string): ReactNode {
  if (!(l.hi > l.lo)) throw new Unreadable();
  const x = (v: number) => PAD + 18 + ((v - l.lo) / (l.hi - l.lo)) * (W - PAD * 2 - 36);
  const y = l.jumps?.length ? 92 : 62;
  let last = -99;
  let up = 0;
  const points = [...(l.points ?? [])].sort((a, b) => a.at - b.at).map((p) => {
    up = x(p.at) - last < 12 + (p.label?.length ?? 0) * 8 ? (up + 1) % 3 : 0;
    last = x(p.at);
    return { ...p, up };
  });
  return (
    <Frame h={y + (l.caption ? 66 : 42)} title={title}>
      <Line a={[PAD, y]} b={[W - PAD, y]} />
      {l.ticks.map((t, i) => (
        <g key={i}>
          <Line a={[x(t.at), y - (t.label ? 9 : 5)]} b={[x(t.at), y + (t.label ? 9 : 5)]} w={1.3} />
          {t.label && <Text x={x(t.at)} y={y + 27} size={13} anchor="middle">{t.label}</Text>}
        </g>
      ))}
      {(l.spans ?? []).map((s, i) => {
        const a = s.from === null ? PAD : x(s.from);
        const b = s.to === null ? W - PAD : x(s.to);
        return (
          <g key={i}>
            <Line a={[a, y]} b={[b, y]} c={MARK} w={6} />
            {s.from === null ? <path d={`M${a - 6} ${y} l14 -8 v16 Z`} fill={MARK} /> : <circle cx={a} cy={y} r={7} fill={s.open[0] ? PAPER : MARK} stroke={MARK} strokeWidth={3} />}
            {s.to === null ? <path d={`M${b + 6} ${y} l-14 -8 v16 Z`} fill={MARK} /> : <circle cx={b} cy={y} r={7} fill={s.open[1] ? PAPER : MARK} stroke={MARK} strokeWidth={3} />}
          </g>
        );
      })}
      {(l.jumps ?? []).map((j, i) => {
        const [a, b] = [x(j.from), x(j.to)];
        const back = b > a ? -1 : 1;
        return (
          <g key={i}>
            <path d={`M${a} ${y - 8} Q${(a + b) / 2} ${y - 74} ${b} ${y - 8} m${back * 11} -5 l${-back * 11} 5 l${back * 2} -12`} fill="none" stroke={MARK} strokeWidth={2.2} />
            <Label at={[(a + b) / 2, y - 50]}>{j.label}</Label>
          </g>
        );
      })}
      {points.map((p, i) => (
        <g key={i}>
          <Dot at={[x(p.at), y]} />
          {p.label && <Label at={[x(p.at), y - 14 - p.up * 15]} size={14}>{p.label}</Label>}
        </g>
      ))}
      {l.caption && <Text x={W / 2} y={y + 54} size={14} fill={SOFT} anchor="middle">{l.caption}</Text>}
    </Frame>
  );
}

function anyNumberLine(p: P, title: string): ReactNode {
  if (some(p.denominator)) {
    // Marks every 1/denominator from 0.
    const max = size(p.max);
    const parts = count(Math.round(max * size(p.denominator)), 400);
    const every = Math.max(1, Math.ceil(parts / 100));
    const named = new Set(list(p.labeled).map((v) => num(v) * num(p.denominator)));
    return numberLine(
      {
        lo: 0,
        hi: max,
        ticks: times(parts + 1, (i) => ({ at: i / num(p.denominator), label: named.has(i) ? show(i / num(p.denominator)) : undefined })).filter((t, i) => t.label || i % every === 0),
        points: recs(p.points).map((q) => ({ at: num(q.at), label: str(q.label) })),
        caption: opt(p.caption),
      },
      title,
    );
  }
  const [lo, hi] = [num(p.min), num(p.max)];
  if (some(p.tick_count)) {
    // Points and jumps are given by tick, which can fall between two marks.
    const n = count(p.tick_count, 201);
    if (n < 2) throw new Unreadable();
    const at = (t: unknown) => lo + (num(t) * (hi - lo)) / (n - 1);
    const every = Math.max(1, some(p.label_step) ? p.label_step : 1);
    const spec: LineSpec = {
      lo,
      hi,
      ticks: times(n, (i) => ({ at: at(i), label: i % every === 0 ? show(at(i)) : undefined })),
      points: recs(p.points).map((q) => ({ at: at(q.tick), label: str(q.label) })),
      jumps: recs(p.jumps, 10).map((j) => ({ from: at(j.from), to: at(j.to), label: opt(j.label) })),
      caption: opt(p.axis_title),
    };
    return p.orientation === "vertical" ? standingLine(spec, opt(p.zero_label), title) : numberLine(spec, title);
  }
  const step = some(p.step) ? p.step : 1;
  const every = some(p.label_every) ? p.label_every * step : step;
  const ring = rec(p.circle);
  const spans: LineSpec["spans"] = recs(p.intervals, 6).map((s) => ({ from: some(s.from) ? s.from : null, to: some(s.to) ? s.to : null, open: [s.from_open === true, s.to_open === true] }));
  if (some(ring.at)) spans.push(p.ray === "right" ? { from: ring.at, to: null, open: [ring.open === true, false] } : p.ray === "left" ? { from: null, to: ring.at, open: [false, ring.open === true] } : { from: ring.at, to: ring.at, open: [ring.open === true, ring.open === true] });
  return numberLine(
    {
      lo,
      hi,
      ticks: marks(lo, hi, step, 60).map((v) => ({ at: v, label: Math.abs((v - lo) / every - Math.round((v - lo) / every)) < 1e-6 ? show(v) : undefined })),
      points: recs(p.points).map((q) => ({ at: num(q.at), label: opt(q.label) })),
      spans,
      caption: opt(p.caption),
    },
    title,
  );
}

function standingLine(l: LineSpec, zero: string, title: string): ReactNode {
  const top = 34;
  const h = 290;
  const x = 190;
  const y = (v: number) => top + h - ((v - l.lo) / (l.hi - l.lo)) * h;
  return (
    <Frame h={top + h + 16} title={title}>
      {l.caption && <Text x={x} y={18} size={13} fill={SOFT} anchor="middle">{l.caption}</Text>}
      <Line a={[x, top]} b={[x, top + h]} />
      {l.ticks.map((t, i) => (
        <g key={i}>
          <Line a={[x - (t.label ? 9 : 5), y(t.at)]} b={[x, y(t.at)]} w={1.3} />
          {t.label && <Text x={x - 14} y={y(t.at) + 5} size={13} anchor="end">{t.label}</Text>}
        </g>
      ))}
      {zero && l.lo <= 0 && l.hi >= 0 && (
        <g>
          <Line a={[x, y(0)]} b={[x + 190, y(0)]} c={SOFT} w={1.2} dash />
          <Text x={x + 196} y={y(0) + 5} size={13} fill={SOFT}>{zero}</Text>
        </g>
      )}
      {(l.points ?? []).map((p, i) => (
        <g key={i}>
          <Dot at={[x, y(p.at)]} />
          <Label at={[x + 14, y(p.at) + 5]} anchor="start">{p.label}</Label>
        </g>
      ))}
    </Frame>
  );
}

function doubleLine(topName: string, bottomName: string, at: { top: string; bottom: string }[], named: { i: number; label: string }[], title: string): ReactNode {
  if (!at.length) throw new Unreadable();
  const x = (i: number) => PAD + 34 + (at.length === 1 ? 0 : (i / (at.length - 1)) * (W - PAD * 2 - 68));
  const small = at.length > 8 ? 11 : 15;
  return (
    <Frame h={196} title={title}>
      <Text x={PAD} y={16} size={13} fill={SOFT}>{topName}</Text>
      <Text x={PAD} y={186} size={13} fill={SOFT}>{bottomName}</Text>
      {[70, 126].map((y) => <Line key={y} a={[PAD, y]} b={[W - PAD, y]} />)}
      {at.map((m, i) => (
        <g key={i}>
          <Line a={[x(i), 62]} b={[x(i), 134]} c={SOFT} w={1.1} dash />
          {[70, 126].map((y) => <Line key={y} a={[x(i), y - 7]} b={[x(i), y + 7]} w={1.4} />)}
          {m.top && <Label at={[x(i), 52]} size={small}>{m.top}</Label>}
          {m.bottom && <Label at={[x(i), 152]} size={small}>{m.bottom}</Label>}
        </g>
      ))}
      {named.map((n) => (
        <g key={n.label}>
          <Dot at={[x(n.i), 70]} />
          <Dot at={[x(n.i), 126]} />
          <Label at={[x(n.i) + 12, 102]} anchor="start">{n.label}</Label>
        </g>
      ))}
    </Frame>
  );
}

// ---- bars and parts ------------------------------------------------------------------------------

interface Strip {
  label: string;
  parts: { w: number; fill?: string; label?: string; dash?: boolean }[];
}
/** Strips one above the other, all to the same scale. */
function strips(rows: Strip[], title: string, opts: { total?: string; note?: string } = {}): ReactNode {
  const widest = Math.max(...rows.map((r) => r.parts.reduce((s, q) => s + q.w, 0)));
  if (!(widest > 0)) throw new Unreadable();
  const k = (W - PAD * 2) / widest;
  const end = 8 + rows.length * 74;
  return (
    <Frame h={end + (opts.total ? 40 : 0) + (opts.note ? 26 : 0) + 4} title={title}>
      {rows.map((r, i) => {
        let x = PAD;
        const y = 8 + i * 74;
        return (
          <g key={i}>
            <Label at={[PAD, y + 14]} anchor="start">{r.label}</Label>
            {r.parts.map((q, j) => {
              const w = q.w * k;
              const at = x;
              x += w;
              return (
                <g key={j}>
                  <Box x={at} y={y + 22} w={w} h={32} fill={q.fill ?? PAPER} dash={q.dash} />
                  {q.label && q.label.length * 7.5 < w && <Label at={[at + w / 2, y + 43]} size={14}>{q.label}</Label>}
                </g>
              );
            })}
          </g>
        );
      })}
      {opts.total && (
        <g>
          <path d={`M${PAD} ${end - 8} v8 H${W - PAD} v-8`} fill="none" stroke={INK} strokeWidth={1.4} />
          <Label at={[W / 2, end + 22]}>{opts.total}</Label>
        </g>
      )}
      {opts.note && <Text x={PAD} y={end + (opts.total ? 54 : 14)} size={13} fill={SOFT}>{opts.note}</Text>}
    </Frame>
  );
}
const split = (parts: number, shaded: number | null, label = ""): Strip["parts"] => times(parts, (i) => ({ w: 1 / parts, fill: shaded !== null && i < shaded ? BLUE : PAPER, dash: shaded === null, label }));
const fractionStrip = (label: string, parts: unknown, shaded: unknown): Strip => ({ label, parts: some(parts) ? split(count(parts, 120), some(shaded) ? shaded : null) : [{ w: 1, dash: true }] });

function columns(bins: { label: string; n: number }[], names: [string, string], title: string, edges?: string[]): ReactNode {
  if (!bins.length) throw new Unreadable();
  const max = Math.max(1, ...bins.map((b) => b.n));
  const step = niceStep(max);
  const [x0, top, h] = [56, 24, 200];
  const w = (W - x0 - PAD) / bins.length;
  const y = (v: number) => top + h - (v / max) * h;
  return (
    <Frame h={top + h + 52} title={title}>
      {marks(0, max, step).map((v) => (
        <g key={v}>
          <line x1={x0} x2={W - PAD} y1={y(v)} y2={y(v)} stroke={GRID} strokeWidth={0.9} />
          <Text x={x0 - 7} y={y(v) + 4} size={12} fill={SOFT} anchor="end">{show(v)}</Text>
        </g>
      ))}
      {bins.map((b, i) => (
        <g key={i}>
          <Box x={x0 + i * w} y={y(b.n)} w={w} h={top + h - y(b.n)} fill={BLUE} />
          {!edges && <Text x={x0 + i * w + w / 2} y={top + h + 17} size={bins.length > 8 ? 11 : 13} anchor="middle">{b.label}</Text>}
        </g>
      ))}
      {edges?.map((e, i) => <Text key={i} x={x0 + i * w} y={top + h + 17} size={12} anchor="middle">{e}</Text>)}
      <Line a={[x0, top + h]} b={[W - PAD, top + h]} />
      <Text x={(x0 + W) / 2} y={top + h + 40} size={13} fill={SOFT} anchor="middle">{names[0]}</Text>
      {names[1] && <Text x={PAD} y={14} size={13} fill={SOFT}>{names[1]}</Text>}
    </Frame>
  );
}

function stacks(rows: { label: string; counts: number[] }[], ticks: string[], name: string, title: string, opts: { cross?: boolean; ring?: { row: number; index: number }; missing?: number } = {}): ReactNode {
  const n = Math.max(2, ticks.length);
  const tallest = Math.max(1, ...rows.flatMap((r) => r.counts));
  const gap = (W - PAD * 2 - 40) / (n - 1);
  const r = Math.max(2.5, Math.min(8, gap / 2 - 1, 110 / (2 * tallest)));
  const rowH = tallest * (r * 2 + 2) + 52;
  const x = (i: number) => PAD + 20 + i * gap;
  return (
    <Frame h={rows.length * rowH + 28 + (opts.missing ? 22 : 0)} title={title}>
      {rows.map((row, k) => {
        const y = (k + 1) * rowH - 24;
        return (
          <g key={k}>
            {row.label && <Text x={PAD} y={k * rowH + 16} size={14}>{row.label}</Text>}
            <Line a={[PAD, y]} b={[W - PAD, y]} />
            {ticks.map((t, i) => (
              <g key={i}>
                <Line a={[x(i), y]} b={[x(i), y + 6]} w={1.2} />
                {t && <Text x={x(i)} y={y + 21} size={ticks.length > 12 ? 11 : 13} anchor="middle">{t}</Text>}
              </g>
            ))}
            {row.counts.flatMap((c, i) =>
              times(c, (j) => {
                const cy = y - r - 3 - j * (r * 2 + 2);
                return opts.cross
                  ? <path key={`${i}-${j}`} d={`M${x(i) - r} ${cy - r} l${2 * r} ${2 * r} m0 ${-2 * r} l${-2 * r} ${2 * r}`} stroke={INK} strokeWidth={2.4} />
                  : <Dot key={`${i}-${j}`} at={[x(i), cy]} r={r} />;
              }),
            )}
            {opts.ring?.row === k && <circle cx={x(opts.ring.index)} cy={y - r - 3} r={r + 5} fill="none" stroke={MARK} strokeWidth={2.4} />}
          </g>
        );
      })}
      <Text x={W / 2} y={rows.length * rowH + 18} size={13} fill={SOFT} anchor="middle">{name}</Text>
      {opts.missing ? <Text x={W / 2} y={rows.length * rowH + 40} size={14} fill={MARK} anchor="middle">{opts.missing === 1 ? "one dot is hidden" : `${opts.missing} dots are hidden`}</Text> : null}
    </Frame>
  );
}

/** Single values, stacked over their own number line. */
function values(p: P, step: number, cross: boolean, title: string): ReactNode {
  const v = list(p.values, 200).map(num);
  if (!v.length) throw new Unreadable();
  const lo = Math.min(...v);
  const n = count(Math.round((Math.max(...v) - lo) / step) + 1, 60);
  const at = times(Math.max(2, n), (i) => Math.round((lo + i * step) * 1000) / 1000);
  return stacks([{ label: "", counts: at.map((a) => v.filter((q) => Math.abs(q - a) < 1e-6).length) }], at.map(show), opt(p.unit), title, { cross });
}

function boxes(groups: P[], axis: { lo: number; hi: number; step: number; name: string } | null, title: string): ReactNode {
  const five = ["min", "q1", "median", "q3", "max"] as const;
  const g = groups.map((q) => ({ label: opt(q.label), v: five.map((k) => num(q[k])) }));
  if (!g.length) throw new Unreadable();
  const lo = axis?.lo ?? g[0].v[0];
  const hi = axis?.hi ?? g[0].v[4];
  if (!(hi > lo)) throw new Unreadable();
  const x = (v: number) => PAD + 22 + ((v - lo) / (hi - lo)) * (W - PAD * 2 - 44);
  const end = 10 + g.length * 78;
  return (
    <Frame h={end + 58} title={title}>
      {g.map(({ label, v }, i) => {
        const y = 52 + i * 78;
        return (
          <g key={i}>
            {label && <Text x={PAD} y={y - 30} size={14}>{label}</Text>}
            <Line a={[x(v[0]), y]} b={[x(v[4]), y]} />
            {[v[0], v[4]].map((e, j) => <Line key={j} a={[x(e), y - 11]} b={[x(e), y + 11]} />)}
            <Box x={x(v[1])} y={y - 20} w={x(v[3]) - x(v[1])} h={40} fill={BLUE} />
            <Line a={[x(v[2]), y - 20]} b={[x(v[2]), y + 20]} w={4} c={MARK} />
            {!axis && v.map((e, j) => <g key={j}><Label at={[x(e), y + 44]}>{show(e)}</Label><Text x={x(e)} y={y + 62 + (j % 2) * 17} size={12} fill={SOFT} anchor="middle">{["lowest", "Q1", "median", "Q3", "highest"][j]}</Text></g>)}
          </g>
        );
      })}
      {axis && (
        <g>
          <Line a={[PAD, end]} b={[W - PAD, end]} />
          {marks(lo, hi, axis.step).map((v) => <g key={v}><Line a={[x(v), end]} b={[x(v), end + 7]} w={1.3} /><Text x={x(v)} y={end + 23} size={12} anchor="middle">{show(v)}</Text></g>)}
          <Text x={W / 2} y={end + 46} size={13} fill={SOFT} anchor="middle">{axis.name}</Text>
        </g>
      )}
    </Frame>
  );
}

// ---- flat shapes ------------------------------------------------------------------------------------

const spread = (deg: number, r: number, c: Pt): Pt => [c[0] + r * Math.cos((deg * Math.PI) / 180), c[1] - r * Math.sin((deg * Math.PI) / 180)];
const Arc = ({ c, r, from, to, tone = MARK }: { c: Pt; r: number; from: number; to: number; tone?: string }) => {
  const [a, b] = [spread(from, r, c), spread(to, r, c)];
  return <path d={`M${a[0]} ${a[1]} A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 0 ${b[0]} ${b[1]}`} fill="none" stroke={tone} strokeWidth={2.2} />;
};

function polygon(p: P, title: string): ReactNode {
  const d = rec(p.dims);
  const u = (v: unknown) => `${show(num(v))} ${opt(p.unit)}`.trim();
  const left = 130;
  const top = 40;
  const fit = (w: number, h: number) => Math.min(300 / size(w), 190 / size(h));
  const h = size(d.height);
  if (p.shape === "l_shape") {
    const w = size(d.width);
    const k = fit(w, h);
    const [nw, nh] = [size(d.notch_width) * k, size(d.notch_height) * k];
    const [r, b] = [left + w * k, top + h * k];
    return (
      <Frame h={b + 40} title={title}>
        <Shape pts={[[left, top], [r - nw, top], [r - nw, top + nh], [r, top + nh], [r, b], [left, b]]} />
        <Shape pts={[[r - nw, top], [r, top], [r, top + nh], [r - nw, top + nh]]} fill="none" dash thin />
        <Label at={[(left + r) / 2, b + 24]}>{u(w)}</Label>
        <Label at={[left - 10, (top + b) / 2]} anchor="end">{u(h)}</Label>
        <Label at={[r - nw / 2, top - 10]}>{u(d.notch_width)}</Label>
        <Label at={[r + 10, top + nh / 2 + 5]} anchor="start">{u(d.notch_height)}</Label>
      </Frame>
    );
  }
  if (some(d.roof)) {
    const w = size(d.width);
    const k = fit(w, h + d.roof);
    const [r, mid, b] = [left + w * k, top + d.roof * k, top + (d.roof + h) * k];
    return (
      <Frame h={b + 40} title={title}>
        <Shape pts={[[left, mid], [r, mid], [(left + r) / 2, top]]} fill={GREEN} />
        <Shape pts={[[left, mid], [r, mid], [r, b], [left, b]]} />
        <Line a={[(left + r) / 2, top]} b={[(left + r) / 2, mid]} dash w={1.4} />
        <Label at={[(left + r) / 2 + 8, (top + mid) / 2 + 8]} anchor="start">{u(d.roof)}</Label>
        <Label at={[(left + r) / 2, b + 24]}>{u(w)}</Label>
        <Label at={[left - 10, (mid + b) / 2]} anchor="end">{u(h)}</Label>
      </Frame>
    );
  }
  // One slanted shape for the rest: its bottom, its top, and how far the top is pushed along.
  const bottom = size(d.base ?? d.bottom);
  const upper = p.shape === "triangle" ? 0 : some(d.top) ? d.top : bottom;
  const push = p.shape === "triangle" ? bottom * 0.35 : some(d.offset) ? d.offset : (bottom - upper) / 2;
  const k = fit(Math.max(bottom, push + upper), h);
  const b = top + h * k;
  const foot = left + push * k;
  return (
    <Frame h={b + 40} title={title}>
      <Shape pts={[[left, b], [left + bottom * k, b], ...(upper ? [[foot + upper * k, top] as Pt] : []), [foot, top]]} />
      <Line a={[foot, top]} b={[foot, b]} dash w={1.4} />
      <path d={`M${foot + 11} ${b} v-11 h-11`} fill="none" stroke={INK} strokeWidth={1.3} />
      <Label at={[left + (bottom * k) / 2, b + 24]}>{u(bottom)}</Label>
      <Label at={[foot + 9, (top + b) / 2]} anchor="start">{u(h)}</Label>
      {some(d.top) && <Label at={[foot + (upper * k) / 2, top - 10]}>{u(upper)}</Label>}
      {some(d.slant) && <Label at={[left + (push * k) / 2 - 10, (top + b) / 2]} anchor="end">{u(d.slant)}</Label>}
    </Frame>
  );
}

const roundThing = (mark: "radius" | "diameter" | "none", label: string, note: string, title: string): ReactNode => (
  <Frame h={note ? 246 : 218} title={title}>
    <circle cx={W / 2} cy={108} r={94} fill={BLUE} fillOpacity={0.55} stroke={INK} strokeWidth={1.8} />
    {mark !== "none" && <Line a={[mark === "diameter" ? W / 2 - 94 : W / 2, 108]} b={[W / 2 + 94, 108]} c={MARK} w={3} />}
    <Dot at={[W / 2, 108]} r={3.5} c={INK} />
    {label && <Label at={[mark === "diameter" ? W / 2 : W / 2 + 47, 96]}>{label}</Label>}
    {note && <Label at={[W / 2, 232]}>{note}</Label>}
  </Frame>
);

function angleLines(p: P, title: string): ReactNode {
  const modes: Record<string, { c: Pt; rays: number[]; slots: Record<string, Pt>; h: number }> = {
    crossing: { c: [W / 2, 116], rays: [25, 205, 105, 285], slots: { a: [25, 105], b: [105, 205], c: [205, 285], d: [285, 385] }, h: 240 },
    linear: { c: [W / 2, 150], rays: [0, 180, 70], slots: { a: [0, 70], b: [70, 180] }, h: 190 },
    right: { c: [180, 160], rays: [0, 90, 38], slots: { a: [0, 38], b: [38, 90] }, h: 196 },
  };
  const m = modes[str(p.mode)] ?? modes.crossing;
  return (
    <Frame h={m.h} title={title}>
      {m.rays.map((r) => <Line key={r} a={m.c} b={spread(r, p.mode === "crossing" ? 105 : 135, m.c)} w={2.2} />)}
      {p.mode === "right" && <path d={`M${m.c[0] + 15} ${m.c[1]} v-15 h-15`} fill="none" stroke={INK} strokeWidth={1.4} />}
      {recs(p.labels, 4).map((l) => {
        const s = m.slots[str(l.slot)];
        if (!s) return null;
        const at = spread((s[0] + s[1]) / 2, 80, m.c);
        return <g key={str(l.slot)}><Arc c={m.c} r={32} from={s[0]} to={s[1]} /><Label at={[at[0], at[1] + 5]} size={17}>{str(l.text)}</Label></g>;
      })}
      <NotToScale y={m.h - 6} />
    </Frame>
  );
}

function transversal(p: P, title: string): ReactNode {
  const slope = 60; // the crossing line's angle
  const at: Pt[] = [[W / 2 + 27, 70], [W / 2 - 27, 164]];
  const wedge = (pos: number): { c: Pt; from: number; to: number } => {
    const w: Pt[] = [[slope, 180], [0, slope], [180, 180 + slope], [180 + slope, 360]];
    const [from, to] = w[(pos - 1) % 4];
    return { c: at[pos <= 4 ? 0 : 1], from, to };
  };
  return (
    <Frame h={250} title={title}>
      {at.map((c, i) => (
        <g key={i}>
          <Line a={[60, c[1]]} b={[W - 60, c[1]]} w={2.2} />
          <path d={`M${W - 96} ${c[1] - 6} l7 6 l-7 6`} fill="none" stroke={INK} strokeWidth={1.8} />
          <Label at={[48, c[1] + 5]}>{i ? "n" : "m"}</Label>
        </g>
      ))}
      <Line a={spread(slope, 66, at[0])} b={spread(180 + slope, 66, at[1])} w={2.2} />
      {times(8, (i) => {
        const w = wedge(i + 1);
        const q = spread((w.from + w.to) / 2, 21, w.c);
        return <Text key={i} x={q[0]} y={q[1] + 4} size={12} fill={SOFT} anchor="middle">{i + 1}</Text>;
      })}
      {recs(p.marks, 4).map((m, i) => {
        const w = wedge(Math.min(8, Math.max(1, count(m.pos, 8))));
        const q = spread((w.from + w.to) / 2, 58, w.c);
        return <g key={i}><Arc c={w.c} r={34} from={w.from} to={w.to} /><Label at={[q[0], q[1] + 5]} size={17}>{str(m.text)}</Label></g>;
      })}
      <NotToScale y={244} />
    </Frame>
  );
}

/** A triangle from its three sides, lying on the longest. */
function sided(sides: number[], labels: string[], names: string[], x: number, wide: number): ReactNode {
  const [a, b, c] = sides.map(size);
  const px = (c * c + b * b - a * a) / (2 * c);
  const h = Math.sqrt(Math.max(0, b * b - px * px));
  const k = Math.min(wide / c, 130 / size(h));
  const [A, B, C]: Pt[] = [[x, 176], [x + c * k, 176], [x + px * k, 176 - h * k]];
  return (
    <g>
      <Shape pts={[A, B, C]} />
      <Label at={[(A[0] + B[0]) / 2, 197]}>{labels[2]}</Label>
      <Label at={[(A[0] + C[0]) / 2 - 8, (A[1] + C[1]) / 2]} anchor="end">{labels[1]}</Label>
      <Label at={[(B[0] + C[0]) / 2 + 8, (B[1] + C[1]) / 2]} anchor="start">{labels[0]}</Label>
      <Label at={[A[0] - 8, 190]} anchor="end" size={13}>{names[0]}</Label>
      <Label at={[B[0] + 8, 190]} anchor="start" size={13}>{names[1]}</Label>
      <Label at={[C[0], C[1] - 8]} size={13}>{names[2]}</Label>
    </g>
  );
}

// ---- solids ----------------------------------------------------------------------------------------

type Cut = "parallel" | "vertical" | null;
/** A box seen from the front, a little above and to the right. Labels are length, width, height. */
function Prism({ l, w, h, labels, x, y, k, cut = null }: { l: number; w: number; h: number; labels?: string[]; x: number; y: number; k: number; cut?: Cut }) {
  const [fw, fh, dx, dy] = [l * k, h * k, w * k * 0.5, w * k * 0.4];
  const top = y + dy;
  const face = (a: Pt[]) => <Shape pts={a} fill={MARK} />;
  return (
    <g>
      <Shape pts={[[x, top], [x + fw, top], [x + fw, top + fh], [x, top + fh]]} />
      <Shape pts={[[x, top], [x + dx, y], [x + fw + dx, y], [x + fw, top]]} fill={SAND} />
      <Shape pts={[[x + fw, top], [x + fw + dx, y], [x + fw + dx, y + fh], [x + fw, top + fh]]} fill={GREEN} />
      {cut === "parallel" && face([[x, top + fh / 2], [x + dx, y + fh / 2], [x + fw + dx, y + fh / 2], [x + fw, top + fh / 2]])}
      {cut === "vertical" && face([[x + dx / 2, y + dy / 2], [x + fw + dx / 2, y + dy / 2], [x + fw + dx / 2, y + dy / 2 + fh], [x + dx / 2, y + dy / 2 + fh]])}
      {labels && (
        <g>
          <Label at={[x + fw / 2, top + fh + 21]}>{labels[0]}</Label>
          <Label at={[x + fw + dx / 2 + 10, top + fh + 2]} anchor="start">{labels[1]}</Label>
          <Label at={[x - 9, top + fh / 2 + 5]} anchor="end">{labels[2]}</Label>
        </g>
      )}
    </g>
  );
}
function prism(l: number, w: number, h: number, labels: string[] | undefined, title: string, opts: { note?: string; cut?: Cut } = {}): ReactNode {
  const k = Math.min(250 / size(l + w * 0.5), 170 / size(h + w * 0.4));
  const tall = (h + w * 0.4) * k;
  return (
    <Frame h={tall + 54 + (opts.note ? 26 : 0)} title={title}>
      <Prism l={size(l)} w={size(w)} h={size(h)} labels={labels} x={130} y={14} k={k} cut={opts.cut} />
      {opts.note && <Label at={[W / 2, tall + 68]} size={14}>{opts.note}</Label>}
    </Frame>
  );
}

/** Cylinder, cone, sphere or square pyramid. r and h are already words: a number, "?" or nothing. */
function roundSolid(solid: string, r: string, h: string, title: string, opts: { note?: string; cut?: Cut } = {}): ReactNode {
  const [cx, top, base, rx, ry] = [220, 34, 190, 88, 22];
  const ell = (y: number, fill = BLUE, s = 1) => <ellipse cx={cx} cy={y} rx={rx * s} ry={ry * s} fill={fill} fillOpacity={0.6} stroke={INK} strokeWidth={1.8} />;
  const cut = opts.cut ?? null;
  const height = h && solid !== "sphere" && (
    <g>
      <Line a={[cx + 124, top]} b={[cx + 124, base]} w={1.6} />
      {[top, base].map((y) => <Line key={y} a={[cx + 117, y]} b={[cx + 131, y]} w={1.6} />)}
      <Label at={[cx + 140, (top + base) / 2]} anchor="start">{h}</Label>
    </g>
  );
  const radius = r && <g><Line a={[cx, solid === "sphere" ? 112 : base]} b={[cx + rx, solid === "sphere" ? 112 : base]} c={MARK} w={3} /><Label at={[cx + rx / 2, (solid === "sphere" ? 112 : base) - 8]}>{r}</Label></g>;
  let body: ReactNode;
  if (solid === "sphere") {
    body = <><circle cx={cx} cy={112} r={rx} fill={BLUE} fillOpacity={0.55} stroke={INK} strokeWidth={1.8} /><ellipse cx={cx} cy={cut ? 96 : 112} rx={cut ? rx - 2 : rx} ry={ry} fill={cut ? MARK : "none"} fillOpacity={0.6} stroke={INK} strokeWidth={1.3} strokeDasharray={cut ? undefined : "6 5"} />{radius}</>;
  } else if (solid === "cone") {
    body = <><path d={`M${cx - rx} ${base} L${cx} ${top} L${cx + rx} ${base}`} fill={BLUE} fillOpacity={0.45} stroke={INK} strokeWidth={1.8} />{ell(base)}{cut === "parallel" ? ell((top + base) / 2 + 16, MARK, 0.6) : cut ? <Shape pts={[[cx, top], [cx - rx, base], [cx + rx, base]]} fill={MARK} /> : null}{radius}{height}</>;
  } else if (solid === "pyramid" || solid === "sq_pyramid") {
    const [A, B, C, D, T]: Pt[] = [[cx - 104, base + 14], [cx + 50, base + 14], [cx + 108, base - 22], [cx - 46, base - 22], [cx, top]];
    const half = (p: Pt, q: Pt): Pt => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    body = (
      <>
        <Shape pts={[A, B, T]} />
        <Shape pts={[B, C, T]} fill={GREEN} />
        {[A, C, T].map((q, i) => <Line key={i} a={D} b={q} dash w={1.3} />)}
        {cut === "parallel" ? <Shape pts={[half(A, T), half(B, T), half(C, T), half(D, T)]} fill={MARK} /> : cut ? <Shape pts={[T, half(A, B), half(D, C)]} fill={MARK} /> : null}
        {r && <Label at={[(A[0] + B[0]) / 2, base + 36]}>{r}</Label>}
        {height}
      </>
    );
  } else {
    body = <><rect x={cx - rx} y={top} width={rx * 2} height={base - top} fill={BLUE} fillOpacity={0.45} stroke={INK} strokeWidth={1.8} />{ell(base)}{cut === "parallel" ? ell((top + base) / 2, MARK) : cut ? <Shape pts={[[cx - rx, top], [cx + rx, top], [cx + rx, base], [cx - rx, base]]} fill={MARK} /> : null}{ell(top, SAND)}{radius}{height}</>;
  }
  return (
    <Frame h={opts.note ? 262 : 236} title={title}>
      {body}
      {opts.note && <Label at={[cx, 252]}>{opts.note}</Label>}
    </Frame>
  );
}
const ofSize = (v: unknown, name: string, unit: string) => (some(v) ? `${name} = ${show(v)} ${unit}`.trim() : "");

function net(p: P, title: string): ReactNode {
  const d = rec(p.dims);
  const u = (v: unknown) => `${show(num(v))} ${opt(p.unit)}`.trim();
  if (p.shape === "tri_prism") {
    const [a, b, c, len] = [size(d.leg_a), size(d.leg_b), size(d.hypotenuse), size(d.length)];
    const k = Math.min((W - 150) / (a + b + c), 270 / (len + 2 * a));
    const [x, y, bot] = [90, 16 + a * k, 16 + (a + len) * k];
    const [m, n] = [x + a * k, x + (a + b) * k];
    return (
      <Frame h={bot + a * k + 16} title={title}>
        {[[x, a], [m, b], [n, c]].map(([at, w], i) => <g key={i}><Box x={at} y={y} w={w * k} h={len * k} fill={i === 1 ? SAND : PAPER} /><Label at={[at + (w * k) / 2, (y + bot) / 2 + 5]} size={14}>{u(w)}</Label></g>)}
        <Shape pts={[[m, y], [n, y], [m, y - a * k]]} />
        <Shape pts={[[m, bot], [n, bot], [m, bot + a * k]]} />
        <Label at={[m - 8, y - (a * k) / 2]} anchor="end" size={14}>{u(a)}</Label>
        <Label at={[(m + n) / 2 + 14, y - (a * k) / 2 - 6]} anchor="start" size={14}>{u(c)}</Label>
        <Label at={[x - 8, (y + bot) / 2 + 5]} anchor="end" size={14}>{u(len)}</Label>
      </Frame>
    );
  }
  if (some(d.side)) {
    const [s, t] = [size(d.side), size(d.slant)];
    const k = 300 / (s + 2 * t);
    const [x, y, q] = [(W - s * k) / 2, 12 + t * k, s * k];
    const [r, b] = [x + q, y + q];
    return (
      <Frame h={324} title={title}>
        <Shape pts={[[x, y], [r, y], [x + q / 2, y - t * k]]} />
        <Shape pts={[[x, b], [r, b], [x + q / 2, b + t * k]]} />
        <Shape pts={[[x, y], [x, b], [x - t * k, y + q / 2]]} />
        <Shape pts={[[r, y], [r, b], [r + t * k, y + q / 2]]} />
        <Box x={x} y={y} w={q} h={q} fill={SAND} />
        <Line a={[x + q / 2, y - t * k]} b={[x + q / 2, y]} dash w={1.3} />
        <Label at={[x + q / 2 + 7, y - (t * k) / 2 + 8]} anchor="start" size={14}>{u(t)}</Label>
        <Label at={[x + q / 2, y + q / 2 + 5]}>{u(s)}</Label>
      </Frame>
    );
  }
  return boxNet(size(d.length), size(d.width), size(d.height), title, { open: p.shape === "open_box", side: [u(d.length), u(d.width), u(d.height)] });
}

function boxNet(l: number, w: number, h: number, title: string, o: { open?: boolean; side?: string[]; faces?: boolean; note?: string }): ReactNode {
  const k = Math.min((W - 110) / (2 * (l + w)), 250 / (h + 2 * w));
  const [x, y] = [70 + w * k, 12 + w * k];
  const faces: [number, number, number, number, string][] = [
    [x, y, l, h, BLUE], [x - w * k, y, w, h, GREEN], [x + l * k, y, w, h, GREEN], [x + (l + w) * k, y, l, h, BLUE],
    ...(o.open ? [] : [[x, y - w * k, l, w, SAND] as [number, number, number, number, string]]), [x, y + h * k, l, w, SAND],
  ];
  const end = y + (h + w) * k;
  return (
    <Frame h={end + (o.side || o.note ? 34 : 12)} title={title}>
      {faces.map(([fx, fy, fw, fh, c], i) => <g key={i}><Shape pts={[[fx, fy], [fx + fw * k, fy], [fx + fw * k, fy + fh * k], [fx, fy + fh * k]]} fill={c} />{o.faces && <Label at={[fx + (fw * k) / 2, fy + (fh * k) / 2 + 5]} size={13}>{`${show(fw)} × ${show(fh)}`}</Label>}</g>)}
      {o.side && <><Label at={[x + (l * k) / 2, end + 22]}>{o.side[0]}</Label><Label at={[x + l * k + 8, end - (w * k) / 2 + 5]} anchor="start">{o.side[1]}</Label><Label at={[x - w * k - 8, y + (h * k) / 2 + 5]} anchor="end">{o.side[2]}</Label></>}
      {o.note && <Text x={W / 2} y={end + 24} size={13} fill={SOFT} anchor="middle">{o.note}</Text>}
    </Frame>
  );
}

// ---- things to count and read ---------------------------------------------------------------------

function Clock({ minutes, c, r }: { minutes: number; c: Pt; r: number }) {
  const at = (deg: number, len: number) => spread(90 - deg, len, c);
  return (
    <g>
      <circle cx={c[0]} cy={c[1]} r={r} fill={PAPER} stroke={INK} strokeWidth={2.4} />
      {times(60, (i) => <Line key={i} a={at(i * 6, r - (i % 5 ? 5 : 11))} b={at(i * 6, r - 1)} w={i % 5 ? 1 : 2} />)}
      {times(12, (i) => { const q = at((i + 1) * 30, r * 0.76); return <Text key={i} x={q[0]} y={q[1] + 5} size={15} anchor="middle">{i + 1}</Text>; })}
      <Line a={c} b={at((minutes / 720) * 360, r * 0.48)} w={6} />
      <Line a={c} b={at((minutes % 60) * 6, r * 0.8)} w={3.4} c={MARK} />
      <Dot at={c} r={4} c={INK} />
    </g>
  );
}

/** The place-value pictures: blocks, grids of a hundred, a short number line, and their labels. */
function placeValue(p: P, title: string): ReactNode {
  const labels = list(p.labels, 8).map(str);
  const lines = labels.flatMap((t) => wrap(t, 44));
  let h = 0;
  let body: ReactNode = null;
  if (some(p.rods) && some(p.flats)) {
    const [flats, rods, units] = [count(p.flats, 9), count(p.rods, 19), count(p.units, 19)];
    const y = flats ? 12 + Math.ceil(flats / 5) * 88 : 12;
    h = y + 110;
    body = (
      <g>
        {times(flats, (i) => <g key={`f${i}`}>{times(100, (j) => <rect key={j} x={PAD + (i % 5) * 92 + (j % 10) * 8} y={12 + Math.floor(i / 5) * 88 + Math.floor(j / 10) * 8} width={8} height={8} fill={BLUE} stroke={INK} strokeWidth={0.5} />)}</g>)}
        {times(rods, (i) => <g key={`r${i}`}>{times(10, (j) => <rect key={j} x={PAD + i * 17} y={y + j * 8} width={8} height={8} fill={GREEN} stroke={INK} strokeWidth={0.6} />)}</g>)}
        {times(units, (i) => <rect key={`u${i}`} x={PAD + 350 + (i % 5) * 17} y={y + Math.floor(i / 5) * 17} width={8} height={8} fill={SAND} stroke={INK} strokeWidth={0.8} />)}
        <Text x={PAD} y={y + 102} size={13} fill={SOFT}>big square = 100 · rod = 10 · small square = 1</Text>
      </g>
    );
  } else if (some(p.shaded) || some(p.left_hundredths)) {
    const grid = (n: number, x: number, key: string) => <g key={key}>{times(100, (i) => <rect key={i} x={x + (i % 10) * 18} y={10 + Math.floor(i / 10) * 18} width={18} height={18} fill={i < n ? BLUE : PAPER} stroke={INK} strokeWidth={0.8} />)}</g>;
    h = 200;
    body = some(p.shaded) ? grid(count(p.shaded, 100), 190, "a") : <>{grid(count(p.left_hundredths, 100), 50, "a")}<Label at={[W / 2, 106]} size={26}>+</Label>{grid(count(p.right_hundredths, 100), 330, "b")}</>;
  } else if (Array.isArray(p.bounds)) {
    const [lo, hi] = pair(p.bounds);
    const dots = [p.point, p.start, ...list(p.values, 10)].filter(some);
    return numberLine({ lo, hi, ticks: [...new Set([lo, ...(lo < 0 && hi > 0 ? [0] : []), hi])].map((v) => ({ at: v, label: show(v) })), points: dots.map((v) => ({ at: v })), caption: labels.join("   ·   ") }, title);
  } else if (some(p.tens_part)) {
    const [a, tens, ones] = [size(p.a), size(p.tens_part), size(p.ones_part)];
    const w = (400 * tens) / a;
    h = 150;
    body = (
      <g>
        <Box x={90} y={30} w={w} h={96} fill={BLUE} />
        <Box x={90 + w} y={30} w={(400 * ones) / a} h={96} fill={GREEN} />
        <Label at={[90 + w / 2, 22]}>{show(tens)}</Label>
        <Label at={[90 + w + (200 * ones) / a, 22]}>{show(ones)}</Label>
        <Label at={[74, 84]} size={18}>{str(p.b)}</Label>
        <Label at={[90 + w / 2, 86]} size={20}>?</Label>
        <Label at={[90 + w + (200 * ones) / a, 86]} size={20}>?</Label>
      </g>
    );
  } else return card("", labels, title);
  return (
    <Frame h={h + lines.length * 26 + 8} title={title}>
      {body}
      {lines.map((t, i) => <Text key={i} x={W / 2} y={h + 20 + i * 26} size={17} anchor="middle">{t}</Text>)}
    </Frame>
  );
}

function ruler(p: P, title: string): ReactNode {
  if (some(p.length_a)) {
    const both = [size(p.length_a), size(p.length_b)];
    return strips(both.map((v, i) => ({ label: `${i ? "B" : "A"}: ${show(v)} cm`, parts: [{ w: v, fill: i ? GREEN : BLUE }] })), title);
  }
  if (some(p.unit_count)) return strips([{ label: "the strip", parts: [{ w: 1, fill: BLUE }] }, { label: "each small unit is 1 cm", parts: split(count(p.unit_count, 60), 0) }], title);
  if (some(p.inch_count)) return strips([{ label: `${str(p.inch_count)} inches`, parts: split(count(p.inch_count, 60), 0) }, { label: `about ${str(p.cm_count)} centimeters (the same strip)`, parts: split(count(p.cm_count, 150), 0) }], title);
  if (some(p.start_tick)) {
    const [a, b] = [count(p.start_tick, 60), count(p.end_tick, 60)];
    const x = (v: number) => PAD + 12 + (v * (W - PAD * 2 - 24)) / (b + 2);
    return (
      <Frame h={136} title={title}>
        <Box x={x(a)} y={12} w={x(b) - x(a)} h={36} fill={BLUE} />
        <Line a={[x(0), 66]} b={[x(b + 2), 66]} />
        {times(b + 3, (i) => <g key={i}><Line a={[x(i), 58]} b={[x(i), 76]} w={1.4} /><Text x={x(i)} y={95} size={13} anchor="middle">{i}</Text></g>)}
        <Text x={W / 2} y={124} size={13} fill={SOFT} anchor="middle">centimeters</Text>
      </Frame>
    );
  }
  const long = some(p.meters) ? [`${show(p.meters)} meters`, "1 m = 100 cm"] : [`${show(num(p.drawing_cm))} cm on the plan`, `1 cm stands for ${show(num(p.meters_per_cm))} m`];
  return (
    <Frame h={112} title={title}>
      <Line a={[70, 56]} b={[W - 70, 56]} w={2.4} />
      {[70, W - 70].map((x) => <Line key={x} a={[x, 42]} b={[x, 70]} w={2.4} />)}
      <Label at={[W / 2, 36]}>{long[0]}</Label>
      <Text x={W / 2} y={98} size={14} fill={SOFT} anchor="middle">{long[1]}</Text>
    </Frame>
  );
}

function balance(p: P, title: string): ReactNode {
  const pan = (v: unknown, cx: number) => {
    const rows: { t: string; w: number }[][] = [[]];
    let used = 0;
    for (const t of list(v, 24).map(str)) {
      const w = Math.max(32, t.length * 9 + 16);
      if (used && used + w > 210) {
        rows.push([]);
        used = 0;
      }
      rows[rows.length - 1].push({ t, w });
      used += w + 5;
    }
    return { rows, cx };
  };
  const pans = [pan(p.left_pan, 146), pan(p.right_pan, W - 146)];
  const plate = 44 + Math.max(...pans.map((q) => q.rows.length)) * 40;
  return (
    <Frame h={plate + 56} title={title}>
      <Line a={[W / 2, 20]} b={[W / 2, plate + 46]} w={7} c={SOFT} />
      <Shape pts={[[W / 2, plate + 14], [W / 2 - 32, plate + 48], [W / 2 + 32, plate + 48]]} fill={SAND} />
      <Line a={[146, 20]} b={[W - 146, 20]} w={5} />
      {pans.map(({ rows, cx }) => (
        <g key={cx}>
          <Line a={[cx, 20]} b={[cx - 112, plate]} w={1.2} c={SOFT} />
          <Line a={[cx, 20]} b={[cx + 112, plate]} w={1.2} c={SOFT} />
          <Line a={[cx - 116, plate]} b={[cx + 116, plate]} w={5} />
          {rows.map((row, i) => {
            let x = cx - (row.reduce((s, q) => s + q.w + 5, -5)) / 2;
            return row.map((q, j) => {
              const at = x;
              x += q.w + 5;
              return <g key={`${i}-${j}`}><Box x={at} y={plate - 38 - (rows.length - 1 - i) * 40} w={q.w} h={34} fill={/[a-z?]/i.test(q.t) ? SAND : PAPER} /><Label at={[at + q.w / 2, plate - 16 - (rows.length - 1 - i) * 40]}>{q.t}</Label></g>;
            });
          })}
        </g>
      ))}
    </Frame>
  );
}

const COLORS: Record<string, string> = { blue: BLUE, red: MARK, green: GREEN, yellow: SAND, white: PAPER };
function spinners(p: P, title: string): ReactNode {
  const all = recs(p.spinners, 4);
  if (!all.length) throw new Unreadable();
  const each = W / all.length;
  const r = Math.min(92, each / 2 - 18);
  return (
    <Frame h={r * 2 + 50} title={title}>
      {all.map((s, i) => {
        const c: Pt = [each * i + each / 2, 34 + r];
        const parts = list(s.sections, 36).map(str);
        if (str(s.label).startsWith("Die"))
          return <g key={i}><Text x={c[0]} y={18} size={14} anchor="middle">{str(s.label)}</Text>{parts.map((t, k) => <g key={k}><Box x={c[0] - 66 + (k % 3) * 44} y={c[1] - 44 + Math.floor(k / 3) * 44} w={44} h={44} /><Label at={[c[0] - 44 + (k % 3) * 44, c[1] - 16 + Math.floor(k / 3) * 44]} size={18}>{t}</Label></g>)}</g>;
        const step = 360 / Math.max(1, parts.length);
        return (
          <g key={i}>
            <Text x={c[0]} y={18} size={14} anchor="middle">{str(s.label)}</Text>
            {parts.map((t, k) => {
              const [from, to] = [90 - (k + 1) * step, 90 - k * step];
              const [a, b, m] = [spread(from, r, c), spread(to, r, c), spread((from + to) / 2, r * 0.66, c)];
              return (
                <g key={k}>
                  {parts.length === 1 ? <circle cx={c[0]} cy={c[1]} r={r} fill={COLORS[t] ?? PAPER} stroke={INK} strokeWidth={1.5} /> : <path d={`M${c[0]} ${c[1]} L${a[0]} ${a[1]} A${r} ${r} 0 ${step > 180 ? 1 : 0} 0 ${b[0]} ${b[1]} Z`} fill={COLORS[t] ?? (k % 2 ? PAPER : SAND)} stroke={INK} strokeWidth={1.5} />}
                  <Label at={[m[0], m[1] + 5]} size={13}>{t}</Label>
                </g>
              );
            })}
          </g>
        );
      })}
    </Frame>
  );
}

/** The first fraction questions: equal fractions, and thirds of a whole. What's asked is null. */
function fractionFields(kind: string, p: P, title: string): ReactNode {
  const f = rec(p.fields);
  const over = (n: unknown, d: unknown) => `${str(n)}/${str(d)}`;
  if ("base_numerator" in f) {
    const [a, b] = [over(f.base_numerator, f.base_denominator), over(f.scaled_numerator, f.scaled_denominator)];
    if (kind === "fraction_bar") return strips([fractionStrip(a, f.base_denominator, f.base_numerator), fractionStrip(b, f.scaled_denominator, f.scaled_numerator)], title);
    if (kind === "ratio_table") return table([["", "original", "scaled"], ["numerator", str(f.base_numerator), str(f.scaled_numerator)], ["denominator", str(f.base_denominator), str(f.scaled_denominator)]], title, { topHead: true, sideHead: true });
    if (kind === "number_line") {
      const n = some(f.scaled_denominator) ? count(f.scaled_denominator, 200) : some(f.base_denominator) ? count(f.base_denominator, 200) : 1;
      return numberLine({ lo: 0, hi: 1, ticks: times(n + 1, (i) => ({ at: i / n, label: i === 0 ? "0" : i === n ? "1" : undefined })), caption: `${a} = ${b}` }, title);
    }
    return card("", [`${a} = ${b}`], title);
  }
  if ("partition_count" in f) return numberLine({ lo: 0, hi: 1, ticks: ["0", "1/3", "2/3", "1"].map((label, i) => ({ at: i / 3, label })), caption: "how many equal steps from 0 to 1?" }, title);
  if ("pieces_present" in f) return strips([{ label: "how many more pieces make the whole?", parts: split(count(f.equal_parts, 60), count(f.pieces_present, 60)) }], title);
  if ("equal_parts" in f) return strips([{ label: `the shaded part is ${over(f.numerator, f.denominator)}`, parts: split(count(f.equal_parts, 60), count(f.numerator, 60)) }], title);
  if ("addend_count" in f) return card("", [`${times(count(f.addend_count, 12), () => over(f.addend_numerator, f.addend_denominator)).join(" + ")} = ? wholes`], title);
  if ("judgment" in f) return card("", [`${over(f.numerator, f.denominator)} makes one whole. True (1) or false (0)?`], title);
  if ("piece_count" in f) return card("", [`How many pieces of 1/${str(f.unit_fraction_denominator)} make one whole?`], title);
  throw new Unreadable();
}

// ---- which drawing goes with which data ---------------------------------------------------------------

const BY_KIND: Record<string, Draw> = {
  card: (p, t) => card(opt(p.heading), list(p.lines, 30).map(str), t),
  statement_list: (p, t) => card(opt(p.heading), list(p.items, 30).map((s, i, all) => (all.length > 1 ? `${i + 1}. ${str(s)}` : str(s))), t),
  table: (p, t) => table([list(p.headers, 12).map(str), ...list(p.rows, 20).map((r) => list(r, 12).map(str))], t, { caption: opt(p.caption), topHead: true }),
  two_way_table: (p, t) => table([["", ...list(p.col_labels, 8).map(str)], ...list(p.cells, 8).map((r, i) => [str(list(p.row_labels)[i]), ...list(r, 8).map(str)])], t, { topHead: true, sideHead: true }),
  machine: (p, t) => table([["in", "out"], ...recs(p.rows, 16).map((r) => [str(r.input), str(r.output)])], t, { caption: `rule: ${str(p.rule)}`, topHead: true }),
  graph: anyGraph,
  plane: anyGraph,
  coordinate_grid: anyGraph,
  scatter: anyGraph,
  number_line: anyNumberLine,
  double_line: (p, t) => doubleLine(opt(p.top_label), opt(p.bottom_label), recs(p.marks, 20).map((m) => ({ top: str(m.top), bottom: str(m.bottom) })), [], t),
  double_number_line: (p, t) => doubleLine(opt(p.top_title), opt(p.bottom_title), list(p.top_labels, 40).map((v, i) => ({ top: str(v), bottom: opt(list(p.bottom_labels)[i]) })), recs(p.points, 10).map((q) => ({ i: num(q.tick), label: str(q.label) })), t),
  fraction_model: (p, t) => strips(recs(p.bars, 8).map((b) => fractionStrip(str(b.label), b.parts, b.shaded)), t, { note: opt(p.note) }),
  tape: (p, t) =>
    strips(
      Array.isArray(p.bars)
        ? recs(p.bars, 8).map((b) => ({ label: opt(b.label), parts: recs(b.segments, 40).map((s) => ({ w: size(s.units), label: opt(s.label), dash: s.ghost === true, fill: s.ghost ? "none" : s.label === "?" ? SAND : BLUE })) }))
        : recs(p.tapes, 8).map((b) => ({ label: opt(b.label), parts: times(count(b.units, 60), (i) => ({ w: 1, label: opt(b.unit_label), fill: some(b.shaded_units) && i < b.shaded_units ? BLUE : PAPER })) })),
      t,
      { total: opt(p.total_label) },
    ),
  percent_bar: (p, t) => {
    const s = recs(p.segments, 6).map((q) => ({ from: num(q.from), to: num(q.to), label: str(q.label) }));
    const total = Math.max(100, ...s.map((q) => q.to));
    const x = (v: number) => PAD + (v / total) * (W - PAD * 2);
    return (
      <Frame h={118 + s.length * 22} title={t}>
        <Text x={PAD} y={18}>{opt(p.whole_label)}</Text>
        <Box x={PAD} y={28} w={x(100) - PAD} h={36} />
        {s.map((q, i) => <Box key={i} x={x(q.from)} y={28} w={x(q.to) - x(q.from)} h={36} fill={[BLUE, MARK, GREEN][i % 3]} />)}
        {[0, 25, 50, 75, 100].map((v) => <g key={v}><Line a={[x(v), 64]} b={[x(v), 71]} w={1.3} /><Text x={x(v)} y={87} size={12} fill={SOFT} anchor={v === 0 ? "start" : v === 100 && total === 100 ? "end" : "middle"}>{v}%</Text></g>)}
        {s.map((q, i) => <g key={i}><rect x={PAD} y={100 + i * 22} width={12} height={12} fill={[BLUE, MARK, GREEN][i % 3]} stroke={INK} /><Text x={PAD + 20} y={111 + i * 22}>{q.label}</Text></g>)}
      </Frame>
    );
  },
  ratio_table: (p, t) => {
    const cols = recs(p.columns, 10);
    const names = list(p.row_labels).map(str);
    return table([[names[0] ?? "", ...cols.map((c) => str(c.a))], [names[1] ?? "", ...cols.map((c) => str(c.b))]], t, { sideHead: true });
  },
  area_model: (p, t) => {
    const [rows, cols, sr, sc] = [count(p.rows, 24), count(p.cols, 24), count(p.shaded_rows, 24), count(p.shaded_cols, 24)];
    const k = Math.min(300 / size(cols), 190 / size(rows), 60);
    const [x, y] = [120, 34];
    return (
      <Frame h={y + rows * k + 34} title={t}>
        {times(rows * cols, (i) => <rect key={i} x={x + (i % cols) * k} y={y + Math.floor(i / cols) * k} width={k} height={k} fill={PAPER} stroke={INK} strokeWidth={1} />)}
        <rect x={x} y={y} width={cols * k} height={sr * k} fill={BLUE} fillOpacity={0.45} />
        <rect x={x} y={y} width={sc * k} height={rows * k} fill={MARK} fillOpacity={0.4} />
        <Label at={[x - 10, y + (sr * k) / 2 + 5]} anchor="end">{opt(p.row_label)}</Label>
        <Label at={[x + (sc * k) / 2, y - 10]}>{opt(p.col_label)}</Label>
        <Text x={x} y={y + rows * k + 24} size={13} fill={SOFT}>{rows * cols} equal pieces in all</Text>
      </Frame>
    );
  },
  area: (p, t) => {
    const parts = recs(p.parts, 8).map((q) => ({ w: size(q.units), label: str(q.width_label) }));
    const total = parts.reduce((s, q) => s + q.w, 0);
    let x = 90;
    return (
      <Frame h={186} title={t}>
        {parts.map((q, i) => {
          const at = x;
          const w = (q.w / size(total)) * 400;
          x += w;
          return <g key={i}><Box x={at} y={30} w={w} h={110} fill={i ? GREEN : BLUE} /><Label at={[at + w / 2, 20]}>{q.label}</Label></g>;
        })}
        <Label at={[78, 90]} anchor="end">{opt(p.height_label)}</Label>
        <Text x={290} y={168} anchor="middle">{opt(p.total_label)}</Text>
      </Frame>
    );
  },
  array: (p, t) => {
    const [rows, cols, gone] = [count(p.rows, 20), count(p.cols, 20), some(p.removed) ? p.removed : 0];
    const k = Math.min(40, 460 / size(cols));
    return <Frame h={rows * k + 16} title={t}>{times(rows * cols, (i) => <circle key={i} cx={PAD + 24 + (i % cols) * k} cy={8 + k / 2 + Math.floor(i / cols) * k} r={k * 0.34} fill={i >= rows * cols - gone ? "none" : BLUE} stroke={INK} strokeWidth={1.4} strokeDasharray={i >= rows * cols - gone ? "4 3" : undefined} />)}</Frame>;
  },
  balance,
  integer_tiles: (p, t) => {
    const rows = [["positive", "+", count(p.positive, 60)], ["negative", "−", count(p.negative, 60)]] as const;
    let y = 8;
    const drawn = rows.map(([name, sign, n]) => {
      const at = y;
      y += 26 + Math.max(1, Math.ceil(n / 14)) * 36;
      return <g key={name}><Text x={PAD} y={at + 12} size={13} fill={SOFT}>{name}</Text>{times(n, (i) => <g key={i}><Box x={PAD + (i % 14) * 37} y={at + 20 + Math.floor(i / 14) * 36} w={30} h={30} fill={sign === "+" ? BLUE : MARK} /><Text x={PAD + 15 + (i % 14) * 37} y={at + 41 + Math.floor(i / 14) * 36} size={18} anchor="middle">{sign}</Text></g>)}</g>;
    });
    return <Frame h={y} title={t}>{drawn}</Frame>;
  },
  dot_plot: (p, t) => {
    const ring = rec(p.mark);
    return stacks(recs(p.rows, 6).map((r) => ({ label: opt(r.label), counts: list(r.counts, 60).map((c) => count(c, 60)) })), list(p.tick_labels, 60).map(opt), opt(p.axis_title), t, { ring: some(ring.row) && some(ring.index) ? { row: ring.row, index: ring.index } : undefined, missing: some(p.hidden_dots) ? p.hidden_dots : 0 });
  },
  histogram: (p, t) => {
    const bins = recs(p.bins, 40);
    const edges = bins.length && some(bins[0].lo) ? [...bins.map((b) => show(num(b.lo))), show(num(bins[bins.length - 1].hi))] : undefined;
    return columns(bins.map((b) => ({ label: opt(b.label), n: num(b.count) })), [opt(p.axis_title ?? p.x_label), opt(p.y_label)], t, edges);
  },
  box_plot: (p, t) => boxes(recs(p.groups, 5), { lo: num(p.axis_min), hi: num(p.axis_max), step: size(p.axis_step), name: opt(p.axis_title) }, t),
  spinner: spinners,
  angle_lines: angleLines,
  transversal,
  triangle_angles: (p, t) => {
    const l = rec(p.labels);
    const [A, B, C]: Pt[] = [[110, 186], [370, 186], [240, 34]];
    return (
      <Frame h={224} title={t}>
        <Shape pts={[A, B, C]} />
        {p.exterior ? <><Line a={B} b={[490, 186]} w={2} /><Arc c={B} r={32} from={0} to={130} /><Label at={[B[0] + 42, B[1] - 44]} size={17}>{str(p.exterior)}</Label></> : null}
        <Label at={[A[0] + 54, A[1] - 12]} size={17}>{opt(l.A)}</Label>
        <Label at={[B[0] - 54, B[1] - 12]} size={17}>{opt(l.B)}</Label>
        <Label at={[C[0], C[1] + 48]} size={17}>{opt(l.C)}</Label>
        <NotToScale y={216} />
      </Frame>
    );
  },
  similar_pair: (p, t) => {
    const side = (v: unknown, x: number) => { const q = rec(v); return sided(list(q.sides, 3).map(num), list(q.labels, 3).map(str), list(q.names, 3).map(str), x, 150); };
    return <Frame h={228} title={t}>{side(p.first, 70)}{side(p.second, 340)}<NotToScale y={222} /></Frame>;
  },
  right_triangle: (p, t) => {
    const legs = list(p.legs, 2).map(str);
    const right = p.angle_at === "right";
    return (
      <Frame h={214} title={t}>
        <Shape pts={[[150, 176], [400, 176], [right ? 150 : 400, 34]]} />
        <path d={right ? "M150 162 h14 v14" : "M400 162 h-14 v14"} fill="none" stroke={INK} strokeWidth={1.4} />
        <Label at={[275, 198]}>{legs[0]}</Label>
        <Label at={[right ? 138 : 412, 110]} anchor={right ? "end" : "start"}>{legs[1]}</Label>
        <Label at={[right ? 288 : 262, 94]} anchor={right ? "start" : "end"}>{opt(p.hypotenuse)}</Label>
        <Label at={[right ? 344 : 206, 170]} size={16}>{opt(p.angle)}</Label>
        <NotToScale y={208} />
      </Frame>
    );
  },
  scale_pair: (p, t) => {
    const one = (v: unknown, x: number, w: number, h: number) => { const q = rec(v); return <g><Text x={x + w / 2} y={18} size={14} fill={SOFT} anchor="middle">{opt(q.title)}</Text><Box x={x} y={52} w={w} h={h} fill={BLUE} />{opt(q.width_label) && <Label at={[x + w / 2, 44]}>{opt(q.width_label)}</Label>}{opt(q.height_label) && <Label at={[x + w + 8, 52 + h / 2 + 5]} anchor="start">{opt(q.height_label)}</Label>}</g>; };
    return <Frame h={204} title={t}>{one(p.drawing, 50, 120, 72)}{one(p.actual, 290, 180, 108)}<Text x={PAD} y={192}>scale: {str(p.scale_label)}</Text><NotToScale y={192} /></Frame>;
  },
  prism: (p, t) => prism(6, 4, 3.6, [str(p.length_label), str(p.width_label), str(p.height_label)], t, { note: opt(p.note) }),
  polygon,
  net,
  circle: (p, t) => {
    const d = rec(p.dims);
    const u = opt(p.unit);
    return p.mark === "diameter" ? roundThing("diameter", ofSize(d.diameter, "d", u), opt(p.note), t) : p.mark === "radius" ? roundThing("radius", ofSize(d.radius, "r", u), opt(p.note), t) : roundThing(String(p.mark).startsWith("diameter") ? "diameter" : "radius", "?", opt(p.note), t);
  },
  composite: (p, t) => {
    const d = rec(p.dims);
    const u = (v: unknown) => `${show(num(v))} ${opt(p.unit)}`.trim();
    if (p.shape === "track") {
      // A rectangle with a half circle on its right end.
      const [l, w] = [size(d.length), size(d.width)];
      const k = Math.min(300 / (l + w / 2), 180 / w);
      const [x, y, r, b] = [120, 36, 120 + l * k, 36 + w * k];
      return (
        <Frame h={b + 16} title={t}>
          <path d={`M${x} ${y} H${r} A${(w * k) / 2} ${(w * k) / 2} 0 0 1 ${r} ${b} H${x} Z`} fill={BLUE} fillOpacity={0.55} stroke={INK} strokeWidth={1.8} />
          <Line a={[r, y]} b={[r, b]} dash w={1.4} />
          <Label at={[(x + r) / 2, y - 10]}>{u(l)}</Label>
          <Label at={[x - 10, (y + b) / 2 + 5]} anchor="end">{u(w)}</Label>
        </Frame>
      );
    }
    if (p.shape === "tri_prism" || p.shape === "tri_prism_surface") {
      const [a, base, l] = [size(d.leg_a ?? d.height), size(d.leg_b ?? d.base), size(d.length)];
      const k = Math.min(200 / (base + l * 0.5), 180 / (a + l * 0.4));
      const back = (q: Pt): Pt => [q[0] + l * k * 0.5, q[1] - l * k * 0.4];
      const y = 14 + (a + l * 0.4) * k;
      const [A, B, C]: Pt[] = [[130, y], [130 + base * k, y], [130, y - a * k]];
      return (
        <Frame h={y + 40} title={t}>
          {[B, C].map((q, i) => <Line key={i} a={back(A)} b={back(q)} dash w={1.3} />)}
          <Line a={A} b={back(A)} dash w={1.3} />
          <Shape pts={[C, B, back(B), back(C)]} fill={GREEN} />
          <Shape pts={[A, B, C]} />
          <path d={`M${A[0] + 12} ${y} v-12 h-12`} fill="none" stroke={INK} strokeWidth={1.3} />
          <Label at={[121, y - (a * k) / 2 + 5]} anchor="end">{u(a)}</Label>
          <Label at={[(A[0] + B[0]) / 2, y + 22]}>{u(base)}</Label>
          <Label at={[(B[0] + back(B)[0]) / 2 + 10, (B[1] + back(B)[1]) / 2 + 14]} anchor="start">{u(l)}</Label>
          {some(d.hypotenuse) && <Label at={[(B[0] + C[0]) / 2 + 10, (B[1] + C[1]) / 2 - 4]} anchor="start">{u(d.hypotenuse)}</Label>}
        </Frame>
      );
    }
    const [bl, bh, tl, th, w] = [d.bottom_length, d.bottom_height, d.top_length, d.top_height, d.width].map(size);
    const k = Math.min(240 / (bl + w * 0.5), 210 / (bh + th + w * 0.4));
    const y = 14 + th * k;
    return (
      <Frame h={y + (bh + w * 0.4) * k + 40} title={t}>
        <Prism l={bl} w={w} h={bh} x={130} y={y} k={k} labels={[u(bl), u(w), u(bh)]} />
        <Prism l={tl} w={w} h={th} x={130} y={14} k={k} />
        <Label at={[121, 14 + (w * 0.4 + th / 2) * k + 5]} anchor="end">{u(th)}</Label>
        <Label at={[130 + (tl / 2) * k, 14 + (w * 0.4 + th) * k - 8]}>{u(tl)}</Label>
      </Frame>
    );
  },
  cross_section: (p, t) => {
    const d = rec(p.dims);
    const u = opt(p.unit);
    const cut: Cut = p.cut === "parallel" ? "parallel" : "vertical";
    if (p.solid !== "rect_prism") return roundSolid(str(p.solid), ofSize(d.radius, "r", u), ofSize(d.height, "h", u), t, { cut });
    const named = some(d.length);
    return prism(named ? num(d.length) : 6, named ? num(d.width) : 4, named ? num(d.height) : 5, named ? [d.length, d.width, d.height].map((v) => `${show(num(v))} ${u}`.trim()) : undefined, t, { cut });
  },
  solid: (p, t) => {
    if (Array.isArray(p.labels)) return roundSolid(str(p.solid), opt(list(p.labels)[0]), opt(list(p.labels)[1]), t, { note: opt(p.note) });
    const d = rec(p.dims);
    const u = opt(p.unit);
    return roundSolid(str(p.solid), p.radius_unknown === true ? "r = ?" : ofSize(d.radius, "r", u), p.height_unknown === true ? "h = ?" : ofSize(d.height, "h", u), t, { note: opt(p.note) });
  },
};

const BY_NAME: Record<string, Draw> = {
  fraction_bar: (p, t) => fractionFields("fraction_bar", p, t),
  number_line: (p, t) => fractionFields("number_line", p, t),
  ratio_table: (p, t) => fractionFields("ratio_table", p, t),
  symbolic: (p, t) => fractionFields("symbolic", p, t),
  controlled_word_context: (p, t) => fractionFields("controlled_word_context", p, t),
  magnitude_shift_v1: placeValue,
  place_value_chips_v1: placeValue,
  decimal_grid_v1: placeValue,
  proportional_base10_v1: placeValue,
  vertical_elevation_v1: placeValue,
  partial_product_grid_v1: placeValue,
  decimal_division_visualizer_v1: placeValue,
  broken_ruler_v1: ruler,
  analog_timeline_v1: (p, t) =>
    some(p.start_minutes) ? (
      <Frame h={248} title={t}><Clock minutes={num(p.start_minutes)} c={[150, 108]} r={96} /><Clock minutes={num(p.end_minutes)} c={[410, 108]} r={96} /><Label at={[150, 234]}>start</Label><Label at={[410, 234]}>end</Label></Frame>
    ) : (
      <Frame h={222} title={t}><Clock minutes={num(p.hour) * 60 + num(p.minutes)} c={[W / 2, 111]} r={102} /></Frame>
    ),
  coin_array_v1: (p, t) => {
    const rows = recs(p.coins, 8);
    return <Frame h={rows.length * 64 + 8} title={t}>{rows.map((c, i) => <g key={i}>{times(count(c.count, 12), (j) => <g key={j}><circle cx={PAD + 28 + j * 60} cy={36 + i * 64} r={26} fill={SAND} stroke={INK} strokeWidth={1.8} /><Label at={[PAD + 28 + j * 60, 41 + i * 64]}>{`${str(c.value)}¢`}</Label></g>)}</g>)}</Frame>;
  },
  graduated_vessel_v1: (p, t) => {
    if (!some(p.volume_ml)) return strips([{ label: `${str(p.liters)} L, and 1 L = 1000 mL`, parts: [{ w: 3, fill: BLUE }] }, { label: `one cup: ${str(p.cup_ml)} mL`, parts: [{ w: 1, fill: GREEN }] }], t);
    const [cap, tick, vol] = [size(p.capacity_ml), size(p.tick_ml), num(p.volume_ml)];
    const n = count(Math.round(cap / tick), 60);
    const y = (v: number) => 236 - (v / cap) * 200;
    return (
      <Frame h={250} title={t}>
        <rect x={230} y={y(vol)} width={120} height={236 - y(vol)} fill={BLUE} />
        <path d="M230 30 V236 H350 V30" fill="none" stroke={INK} strokeWidth={2.4} />
        {times(n + 1, (i) => <g key={i}><Line a={[230, y(i * tick)]} b={[i % 2 && n > 10 ? 242 : 254, y(i * tick)]} w={1.4} />{(n <= 10 || i % 2 === 0) && <Text x={220} y={y(i * tick) + 5} size={13} anchor="end">{show(i * tick)}</Text>}</g>)}
        <Text x={220} y={18} size={13} fill={SOFT} anchor="end">mL</Text>
      </Frame>
    );
  },
  tally_chart_v1: (p, t) => {
    const rows = recs(p.categories, 10);
    return <Frame h={rows.length * 56 + 8} title={t}>{rows.map((c, i) => <g key={i}><Text x={PAD} y={38 + i * 56} size={16}>{str(c.name)}</Text>{times(count(c.count, 40), (j) => { const x = 130 + Math.floor(j / 5) * 80; const y = 12 + i * 56; return j % 5 === 4 ? <Line key={j} a={[x - 8, y + 34]} b={[x + 50, y + 4]} w={2.4} /> : <Line key={j} a={[x + (j % 5) * 14, y]} b={[x + (j % 5) * 14, y + 38]} w={2.4} />; })}</g>)}</Frame>;
  },
  bar_chart_v1: (p, t) => {
    const cats = recs(p.categories, 12).map((c) => ({ name: str(c.name), n: num(c.count) }));
    const max = Math.max(1, ...cats.map((c) => c.n));
    const x = (v: number) => 130 + (v / max) * (W - 160);
    const end = 12 + cats.length * 48;
    return (
      <Frame h={end + 34} title={t}>
        {marks(0, max, size(p.scale)).map((v) => <g key={v}><line x1={x(v)} x2={x(v)} y1={8} y2={end} stroke={GRID} /><Text x={x(v)} y={end + 20} size={13} anchor="middle">{show(v)}</Text></g>)}
        {cats.map((c, i) => <g key={i}><Text x={120} y={40 + i * 48} anchor="end">{c.name}</Text><Box x={130} y={18 + i * 48} w={x(c.n) - 130} h={32} fill={BLUE} /></g>)}
        <Line a={[130, 8]} b={[130, end]} />
      </Frame>
    );
  },
  data_line_plot_v1: (p, t) => values(p, 0.25, true, t),
  dot_plot_v1: (p, t) => values(p, 1, false, t),
  protractor_angle_v1: (p, t) => {
    const known = some(p.known_degrees);
    const deg = num(known ? p.known_degrees : p.angle_degrees);
    const c: Pt = [W / 2, 214];
    return (
      <Frame h={236} title={t}>
        <path d={`M${c[0] - 190} ${c[1]} A190 190 0 0 1 ${c[0] + 190} ${c[1]} Z`} fill={PAPER} stroke={INK} strokeWidth={1.8} />
        {times(19, (i) => <Line key={i} a={spread(i * 10, 190, c)} b={spread(i * 10, i % 3 ? 180 : 174, c)} w={1.4} />)}
        {times(7, (i) => { const q = spread(i * 30, 158, c); return <Text key={i} x={q[0]} y={q[1] + (i % 6 ? 5 : -6)} size={13} anchor="middle">{i * 30}</Text>; })}
        <Line a={spread(deg, 200, c)} b={c} c={MARK} w={3.4} />
        <Line a={c} b={spread(0, 200, c)} c={MARK} w={3.4} />
        {known && <><Label at={spread(deg / 2, 74, c)} size={17}>{`${show(deg)}°`}</Label><Label at={spread((deg + 180) / 2, 74, c)} size={18}>?</Label></>}
        <Dot at={c} r={4} c={INK} />
      </Frame>
    );
  },
  tiling_grid_2d_v1: (p, t) => {
    if (some(p.base)) return polygon({ shape: "triangle", unit: "cm", dims: { base: p.base, height: p.height } }, t);
    if (!some(p.rows)) {
      const [l, w] = [size(p.length), size(p.width)];
      const k = Math.min(300 / l, 180 / w);
      return <Frame h={w * k + 44} title={t}><Box x={130} y={32} w={l * k} h={w * k} fill={BLUE} /><Label at={[130 + (l * k) / 2, 22]}>{`${show(l)} cm`}</Label><Label at={[120, 37 + (w * k) / 2]} anchor="end">{`${show(w)} cm`}</Label></Frame>;
    }
    const [rows, cols] = [count(p.rows, 30), count(p.columns, 30)];
    const k = Math.min(40, 480 / size(cols), 260 / size(rows));
    return <Frame h={rows * k + 16} title={t}>{times(rows * cols, (i) => <rect key={i} x={PAD + (i % cols) * k} y={8 + Math.floor(i / cols) * k} width={k} height={k} fill={BLUE} fillOpacity={0.55} stroke={INK} strokeWidth={1.2} />)}</Frame>;
  },
  box_plot_v1: (p, t) => boxes([p], null, t),
  isometric_prism_v1: (p, t) => {
    const cm = (q: P) => [q.length, q.width, q.height].map((v) => `${show(num(v))} cm`);
    if (Array.isArray(p.faces)) return boxNet(size(p.length), size(p.width), size(p.height), t, { faces: true, note: "sizes in centimeters" });
    if (!Array.isArray(p.prisms)) return prism(num(p.length), num(p.width), num(p.height), cm(p), t);
    const both = recs(p.prisms, 3);
    const k = Math.min(...both.map((q) => Math.min(130 / size(num(q.length) + num(q.width) * 0.5), 150 / size(num(q.height) + num(q.width) * 0.4))));
    return <Frame h={226} title={t}>{both.map((q, i) => <g key={i}><Prism l={size(q.length)} w={size(q.width)} h={size(q.height)} labels={cm(q)} x={70 + i * 270} y={14} k={k} /><Text x={70 + i * 270} y={216} size={14} fill={SOFT}>box {i + 1}</Text></g>)}</Frame>;
  },
  circle_slice_dissection_v1: (p, t) => roundThing("radius", ofSize(p.radius, "r", "cm"), "", t),
  scatter_plot_v1: (p, t) => {
    const [a, b] = pts(p.points);
    if (!a || !b || a.x === b.x) throw new Unreadable();
    const m = (b.y - a.y) / (b.x - a.x);
    return graph({ x: [0, Math.max(a.x, b.x) + 1], y: [0, Math.max(a.y, b.y) + 3], names: ["x", "y"], segments: [{ a: [a.x, a.y], b: [b.x, a.y + m * (b.x - a.x)] }], points: [a, b].map((q) => ({ ...q, label: `(${show(q.x)}, ${show(q.y)})`, tone: "primary" })) }, t);
  },
  solid_3d_dissection_v1: (p, t) =>
    p.solid === "slice"
      ? prism(num(p.length), num(p.width), num(p.height), [p.length, p.width, p.height].map((v) => `${show(num(v))} cm`), t, { cut: "parallel", note: "cut parallel to the base" })
      : roundSolid(str(p.solid), ofSize(p.radius, "r", "cm"), ofSize(p.height, "h", "cm"), t),
};

/** The drawing, or null when this version can't draw it: the words are shown instead. */
export function drawTestPicture(d: Data): ReactNode {
  const kind = typeof d.params.kind === "string" ? d.params.kind : "";
  const draw = kind && !("fields" in d.params) && Object.hasOwn(BY_KIND, kind) ? BY_KIND[kind] : Object.hasOwn(BY_NAME, d.kind) ? BY_NAME[d.kind] : undefined;
  if (!draw) return null;
  try {
    return draw(d.params, d.alt || "The question's picture");
  } catch {
    return null; // data in a shape this version doesn't know
  }
}

/** Anything drawTestPicture missed still can't take the board down. */
class Safe extends Component<{ instead: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.instead : this.props.children;
  }
}

export function TestPicture({ data }: { data: Data }) {
  const inWords = <p className="caption">{data.alt || "This picture can't be drawn here."}</p>;
  const drawn = drawTestPicture(data);
  return drawn ? <Safe instead={inWords}>{drawn}</Safe> : inWords;
}
