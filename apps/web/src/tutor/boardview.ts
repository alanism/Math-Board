// What the tutor sees of the board, and how it may draw on it.
// - boardJson: the cards, the plan, the engine's results and the drawing with coordinates.
// - snapshotPng: a picture of the drawing (and the engine's picture) for the model's eyes.
// - applyDrawActions: the tutor's draw_on_board actions, validated, as one new sketch.
import type { EngineOk } from "../engine/protocol";
import { EMPTY_SKETCH, MAX_STROKES, bbox, decimate, eraseStroke, moveStroke, outline, pathData, upsertLabel, UNKNOWN_REF, type Sketch, type Stroke } from "../model/sketch";
import { newId } from "../model/templates";
import type { Problem } from "../model/types";

const r = (n: number) => Math.round(n);

export function boardJson(p: Problem, engine: EngineOk | undefined, includeAnswer: boolean) {
  const sk = p.sketch ?? EMPTY_SKETCH;
  const box = bbox(sk);
  return {
    title: p.title,
    issue: p.issue,
    knowns: p.knowns.map((k) => ({ id: k.id, label: k.label, value: k.value, unit: k.unit })),
    unknown: p.want,
    plan: p.steps.map((s) => ({ id: s.id, op: s.op, label: s.label })),
    engine: engine
      ? {
          shape: engine.shape,
          steps: engine.steps.map((s) => ({ id: s.id, label: s.label, kind: s.kind, ...(includeAnswer || s.id !== engine.answer.step ? { result: s.result.display } : {}) })),
          ...(includeAnswer ? { answer: engine.answer.display } : {}),
        }
      : null,
    drawing: {
      coordinates: "board units; x grows to the right, y grows downward",
      area_in_use: box ? { x0: r(box.x0), y0: r(box.y0), x1: r(box.x1), y1: r(box.y1) } : null,
      free_area_hint: box ? { x0: r(box.x0), y0: r(box.y1 + 40), x1: r(box.x0 + 600), y1: r(box.y1 + 400) } : { x0: 20, y0: 20, x1: 620, y1: 360 },
      marks: sk.strokes.map((s) => {
        if (s.tool === "pen" || s.tool === "highlighter") {
          const pts = decimate(s.points, 24);
          return { id: s.id, kind: s.tool, color: s.color, points: pts.slice(0, 40).map(r) };
        }
        const [x1, y1] = [s.points[0], s.points[1]];
        const [x2, y2] = [s.points[s.points.length - 2], s.points[s.points.length - 1]];
        return { id: s.id, kind: s.tool, color: s.color, x1: r(x1), y1: r(y1), x2: r(x2), y2: r(y2) };
      }),
      labels: sk.labels.map((l) => ({ id: l.id, x: r(l.x), y: r(l.y), ...(l.ref ? { tied_to: l.ref } : { text: l.text ?? "" }), ...(l.anchor ? { points_at: l.anchor } : {}) })),
    },
  };
}

// ---- snapshot ---------------------------------------------------------------------

const HEX: Record<string, string> = { ink: "#2a2420", you: "#2c4f9e", marker: "#df6b3c", grass: "#5db85c", hi: "#f8dc4c" };
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** SVG text of the drawing in world units, with a light coordinate grid the model can read. */
export function drawingSvg(sk: Sketch, labelText: (ref: string) => string): string {
  const b = bbox(sk) ?? { x0: 0, y0: 0, x1: 640, y1: 380 };
  const x0 = Math.floor((b.x0 - 40) / 100) * 100;
  const y0 = Math.floor((b.y0 - 40) / 100) * 100;
  const x1 = Math.ceil((b.x1 + 40) / 100) * 100;
  const y1 = Math.ceil((b.y1 + 40) / 100) * 100;
  const parts: string[] = [`<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" fill="#fffdf6"/>`];
  for (let x = x0; x <= x1; x += 100) parts.push(`<line x1="${x}" y1="${y0}" x2="${x}" y2="${y1}" stroke="#c9d6e8" stroke-width="1"/><text x="${x + 2}" y="${y0 + 12}" font-size="11" fill="#8fa3bf">${x}</text>`);
  for (let y = y0; y <= y1; y += 100) parts.push(`<line x1="${x0}" y1="${y}" x2="${x1}" y2="${y}" stroke="#c9d6e8" stroke-width="1"/><text x="${x0 + 2}" y="${y - 2}" font-size="11" fill="#8fa3bf">${y}</text>`);
  for (const s of sk.strokes) {
    parts.push(`<path d="${pathData(s)}" fill="none" stroke="${HEX[s.color] ?? HEX.ink}" stroke-width="${s.width}" stroke-opacity="${s.tool === "highlighter" ? 0.45 : 1}" stroke-linecap="round" stroke-linejoin="round"/>`);
  }
  for (const l of sk.labels) {
    const text = l.ref ? labelText(l.ref) : l.text || "…";
    const w = text.length * 8 + 14;
    const anchor = l.anchor ? sk.strokes.find((s) => s.id === l.anchor) : undefined;
    if (anchor) {
      const o = outline(anchor);
      parts.push(`<line x1="${l.x + w / 2}" y1="${l.y + 24}" x2="${o[0]}" y2="${o[1]}" stroke="#df6b3c" stroke-dasharray="4 3"/>`);
    }
    parts.push(`<rect x="${l.x}" y="${l.y}" width="${w}" height="24" rx="3" fill="${l.ref ? "#bcd8f0" : "#f7e38a"}" stroke="#2a2420"/><text x="${l.x + 7}" y="${l.y + 17}" font-size="14" font-family="sans-serif" fill="#2a2420">${esc(text)}</text>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}" width="${x1 - x0}" height="${y1 - y0}">${parts.join("")}</svg>`;
}

/** Resolve CSS variables in a live SVG (the engine's picture) so it renders on its own. */
export function standaloneSvg(el: SVGSVGElement): string {
  const root = getComputedStyle(document.documentElement);
  const clone = el.cloneNode(true) as SVGSVGElement;
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  const vb = el.viewBox.baseVal;
  clone.setAttribute("width", String(vb?.width || el.clientWidth));
  clone.setAttribute("height", String(vb?.height || el.clientHeight));
  for (const node of [clone, ...clone.querySelectorAll("*")]) {
    for (const a of [...node.attributes]) {
      if (a.value.includes("var(")) a.value = a.value.replace(/var\((--[\w-]+)\)/g, (_, v) => root.getPropertyValue(v).trim() || "#2a2420");
    }
    const st = (node as SVGElement).getAttribute("style");
    if (st?.includes("var(")) (node as SVGElement).setAttribute("style", st.replace(/var\((--[\w-]+)\)/g, (_, v) => root.getPropertyValue(v).trim()));
  }
  return new XMLSerializer().serializeToString(clone);
}

async function svgToImage(svg: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  return img;
}

/** One PNG: the user's drawing on the left (with coordinates), the engine's picture on the right. */
export async function snapshotPng(drawing: string, engineSvg?: string, maxWidth = 1280): Promise<string> {
  const a = await svgToImage(drawing);
  const b = engineSvg ? await svgToImage(engineSvg).catch(() => undefined) : undefined;
  const gap = 24;
  const w = a.width + (b ? gap + b.width : 0);
  const h = Math.max(a.height, b?.height ?? 0);
  const k = Math.min(1, maxWidth / w);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * k);
  canvas.height = Math.round(h * k);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#f8f5ee";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(k, k);
  ctx.drawImage(a, 0, 0);
  if (b) ctx.drawImage(b, a.width + gap, 0);
  return canvas.toDataURL("image/png");
}

// ---- the tutor's drawing actions -----------------------------------------------------

export interface DrawAction {
  do: "add_line" | "add_rect" | "add_circle" | "add_label" | "move" | "erase";
  id?: string; // move/erase: the mark or label id
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  dx?: number;
  dy?: number;
  text?: string;
  ref?: string; // add_label: a known id, or "?" for the unknown
  points_at?: string; // add_label: a mark id to point at
}

export const MAX_ACTIONS = 24;
const LIMIT = 20_000;
const ok = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= LIMIT;

export function applyDrawActions(
  sketch: Sketch,
  actions: unknown,
  knownIds: string[],
  checkText: (t: string) => string = (t) => t,
): { sketch: Sketch; applied: string[]; errors: string[] } {
  let sk = sketch;
  const applied: string[] = [];
  const errors: string[] = [];
  const list = (Array.isArray(actions) ? actions : []).slice(0, MAX_ACTIONS) as DrawAction[];
  if (Array.isArray(actions) && actions.length > MAX_ACTIONS) errors.push(`Only the first ${MAX_ACTIONS} actions were used.`);
  list.forEach((a, i) => {
    const where = `action ${i + 1}`;
    if (!a || typeof a !== "object") return void errors.push(`${where}: not an action`);
    if (a.do === "add_line" || a.do === "add_rect" || a.do === "add_circle") {
      if (![a.x1, a.y1, a.x2, a.y2].every(ok)) return void errors.push(`${where}: needs x1, y1, x2, y2 as numbers`);
      if (sk.strokes.length >= MAX_STROKES) return void errors.push(`${where}: the drawing is full`);
      const st: Stroke = { id: newId("t"), tool: a.do === "add_line" ? "line" : a.do === "add_rect" ? "rect" : "circle", color: "grass", width: 2.5, points: [a.x1!, a.y1!, a.x2!, a.y2!] };
      sk = { ...sk, strokes: [...sk.strokes, st] };
      applied.push(`${a.do} ${st.id}`);
    } else if (a.do === "add_label") {
      if (![a.x1, a.y1].every(ok)) return void errors.push(`${where}: needs x1, y1`);
      const ref = typeof a.ref === "string" && (a.ref === UNKNOWN_REF || knownIds.includes(a.ref)) ? a.ref : undefined;
      if (a.ref && !ref) errors.push(`${where}: "${a.ref}" isn't a known, so the label is plain text`);
      const anchor = typeof a.points_at === "string" && sk.strokes.some((s) => s.id === a.points_at) ? a.points_at : undefined;
      const text = ref ? undefined : checkText(String(a.text ?? a.ref ?? "").slice(0, 120));
      const id = newId("l");
      sk = upsertLabel(sk, { id, x: a.x1!, y: a.y1!, ref, text, anchor });
      applied.push(`add_label ${id}`);
    } else if (a.do === "move") {
      if (!ok(a.dx) || !ok(a.dy) || typeof a.id !== "string") return void errors.push(`${where}: needs id, dx, dy`);
      if (sk.strokes.some((s) => s.id === a.id)) sk = moveStroke(sk, a.id, a.dx, a.dy);
      else if (sk.labels.some((l) => l.id === a.id)) sk = { ...sk, labels: sk.labels.map((l) => (l.id === a.id ? { ...l, x: l.x + a.dx!, y: l.y + a.dy! } : l)) };
      else return void errors.push(`${where}: no mark or label "${a.id}"`);
      applied.push(`move ${a.id}`);
    } else if (a.do === "erase") {
      if (typeof a.id !== "string") return void errors.push(`${where}: needs id`);
      if (sk.strokes.some((s) => s.id === a.id)) sk = eraseStroke(sk, a.id);
      else if (sk.labels.some((l) => l.id === a.id)) sk = { ...sk, labels: sk.labels.filter((l) => l.id !== a.id) };
      else return void errors.push(`${where}: no mark or label "${a.id}"`);
      applied.push(`erase ${a.id}`);
    } else errors.push(`${where}: unknown action "${String((a as { do?: unknown }).do)}"`);
  });
  return { sketch: sk, applied, errors };
}
