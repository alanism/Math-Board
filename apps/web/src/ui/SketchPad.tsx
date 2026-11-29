// The drafting table: draw the problem yourself, then tie your numbers to the marks.
// Pen, highlighter and the Greek constructions (straightedge line, rectangle, compass circle).
// Live ink is written straight to the DOM on each pointer move, so drawing never waits for React.
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import type { Known } from "../model/types";
import {
  UNKNOWN_REF,
  addStroke,
  closestOnStroke,
  decimate,
  eraseStroke,
  fitView,
  hitStroke,
  moveStroke,
  pathData,
  removeLabel,
  toWorld,
  upsertLabel,
  zoomAt,
  MAX_POINTS,
  type InkColor,
  type InkTool,
  type Sketch,
  type SketchLabel,
  type Stroke,
  type View,
} from "../model/sketch";
import { newId } from "../model/templates";

type Tool = InkTool | "eraser" | "move" | "text" | "tie" | "pan";

const TOOLS: { id: Tool; name: string; key: string; icon: string }[] = [
  { id: "pen", name: "Pen", key: "p", icon: "✎" },
  { id: "highlighter", name: "Highlighter", key: "h", icon: "▬" },
  { id: "line", name: "Straight line", key: "l", icon: "╱" },
  { id: "rect", name: "Rectangle", key: "r", icon: "▭" },
  { id: "circle", name: "Compass circle", key: "o", icon: "◯" },
  { id: "tie", name: "Tie a number to a mark", key: "n", icon: "#" },
  { id: "text", name: "Text note", key: "t", icon: "T" },
  { id: "move", name: "Move", key: "v", icon: "✥" },
  { id: "eraser", name: "Eraser", key: "e", icon: "⌫" },
  { id: "pan", name: "Pan", key: " ", icon: "✋" },
];

const COLORS: { id: InkColor; name: string; css: string }[] = [
  { id: "ink", name: "Ink", css: "var(--ll-ink)" },
  { id: "you", name: "Blue pen", css: "var(--ll-ink-you)" },
  { id: "marker", name: "Marker", css: "var(--ll-marker)" },
  { id: "grass", name: "Green", css: "var(--ll-grass)" },
];
const css = (c: InkColor) => (c === "hi" ? "var(--ll-hi)" : COLORS.find((x) => x.id === c)?.css ?? "var(--ll-ink)");

type Gesture =
  | { kind: "ink"; pointer: number; tool: InkTool; points: number[] }
  | { kind: "shape"; pointer: number; tool: InkTool; x0: number; y0: number; x1: number; y1: number }
  | { kind: "pan"; pointer: number; sx: number; sy: number; view: View }
  | { kind: "erase"; pointer: number }
  | { kind: "move-stroke"; pointer: number; id: string; wx: number; wy: number }
  | { kind: "move-label"; pointer: number; id: string; wx: number; wy: number }
  | { kind: "pinch"; ids: [number, number]; dist: number; cx: number; cy: number; view: View };

export interface SketchPadProps {
  sketch: Sketch;
  knowns: Known[];
  want: string;
  answer?: string; // shown on the unknown's label once the user has checked
  onChange: (sk: Sketch) => void;
  onKnown: (id: string, value: string, unit: string) => void;
  fitKey?: number; // bump to fit the view to the drawing (after the tutor draws)
}

export function SketchPad({ sketch, knowns, want, answer, onChange, onKnown, fitKey }: SketchPadProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const liveRef = useRef<SVGPathElement>(null);
  const [tool, setTool] = useState<Tool>("pen");
  const [color, setColor] = useState<InkColor>("you");
  const [view, setView] = useState<View>({ x: 0, y: 0, s: 1 });
  const [draft, setDraft] = useState<Sketch | null>(null); // during erase/move gestures
  const [editing, setEditing] = useState<string | null>(null); // label id with an open editor
  const [expanded, setExpanded] = useState(false);
  const gesture = useRef<Gesture | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number; type: string }>());
  const penSeen = useRef(false);
  const viewRef = useRef(view);
  viewRef.current = view;
  const shown = draft ?? sketch;

  // Fit the drawing when it first appears.
  useEffect(() => {
    const el = wrapRef.current;
    if (el && sketch.strokes.length + sketch.labels.length > 0) setView(fitView(sketch, el.clientWidth, el.clientHeight));
    // only on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const el = wrapRef.current;
    if (fitKey && el) setView(fitView(sketch, el.clientWidth, el.clientHeight));
    // only when asked
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey]);

  // Wheel: pinch-zoom on trackpads (ctrlKey) or pan. Needs a non-passive listener.
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) setView((v) => zoomAt(v, e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.01)));
      else setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const local = (e: { clientX: number; clientY: number }) => {
    const r = svgRef.current!.getBoundingClientRect();
    return { sx: e.clientX - r.left, sy: e.clientY - r.top };
  };

  const setLive = (d: string, st?: { width: number; color: InkColor; highlighter: boolean }) => {
    const el = liveRef.current;
    if (!el) return;
    el.setAttribute("d", d);
    if (st) {
      el.setAttribute("stroke", css(st.color));
      el.setAttribute("stroke-width", String(st.width));
      el.setAttribute("stroke-opacity", st.highlighter ? "0.45" : "1");
    }
  };

  const widthFor = (t: InkTool) => (t === "highlighter" ? 16 : t === "pen" ? 3 : 2.5);
  const colorFor = (t: InkTool): InkColor => (t === "highlighter" ? "hi" : color);

  const onPointerDown = (e: RPointerEvent<SVGSVGElement>) => {
    if (editing) setEditing(null);
    const { sx, sy } = local(e);
    pointers.current.set(e.pointerId, { x: sx, y: sy, type: e.pointerType });
    if (e.pointerType === "pen") penSeen.current = true;
    try {
      svgRef.current!.setPointerCapture(e.pointerId);
    } catch {
      /* the pointer is already gone */
    }

    // Two fingers: pinch and pan, abandoning any stroke in progress.
    const touches = [...pointers.current.entries()].filter(([, p]) => p.type === "touch");
    if (touches.length === 2) {
      const [[ida, a], [idb, b]] = touches;
      setLive("");
      gesture.current = { kind: "pinch", ids: [ida, idb], dist: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, view: viewRef.current };
      return;
    }
    if (gesture.current) return;

    const w = toWorld(viewRef.current, sx, sy);
    const tol = 8 / viewRef.current.s;
    const palm = e.pointerType === "touch" && penSeen.current; // with a stylus around, fingers pan
    const t: Tool = e.button === 1 || palm ? "pan" : tool;

    if (t === "pan") {
      gesture.current = { kind: "pan", pointer: e.pointerId, sx, sy, view: viewRef.current };
    } else if (t === "pen" || t === "highlighter") {
      gesture.current = { kind: "ink", pointer: e.pointerId, tool: t, points: [w.x, w.y] };
      setLive(pathData({ id: "", tool: t, color: colorFor(t), width: 1, points: [w.x, w.y] }), { width: widthFor(t), color: colorFor(t), highlighter: t === "highlighter" });
    } else if (t === "line" || t === "rect" || t === "circle") {
      gesture.current = { kind: "shape", pointer: e.pointerId, tool: t, x0: w.x, y0: w.y, x1: w.x, y1: w.y };
      setLive("", { width: widthFor(t), color: colorFor(t), highlighter: false });
    } else if (t === "eraser") {
      gesture.current = { kind: "erase", pointer: e.pointerId };
      const hit = hitStroke(sketch.strokes, w.x, w.y, tol);
      setDraft(hit ? eraseStroke(sketch, hit.id) : sketch);
    } else if (t === "move") {
      const label = hitLabel(sketch.labels, w.x, w.y);
      if (label) {
        gesture.current = { kind: "move-label", pointer: e.pointerId, id: label.id, wx: w.x, wy: w.y };
      } else {
        const hit = hitStroke(sketch.strokes, w.x, w.y, tol);
        if (hit) gesture.current = { kind: "move-stroke", pointer: e.pointerId, id: hit.id, wx: w.x, wy: w.y };
        else gesture.current = { kind: "pan", pointer: e.pointerId, sx, sy, view: viewRef.current };
      }
      setDraft(sketch);
    } else if (t === "text" || t === "tie") {
      const existing = hitLabel(sketch.labels, w.x, w.y);
      if (existing) {
        setEditing(existing.id);
        return;
      }
      const anchor = t === "tie" ? hitStroke(sketch.strokes, w.x, w.y, 14 / viewRef.current.s) : undefined;
      // Place the new label where it can be seen: inside the visible part of the drawing.
      const v = viewRef.current;
      const el = wrapRef.current;
      const maxX = el ? (el.clientWidth - v.x) / v.s - 170 / v.s : w.x;
      const minY = (8 - v.y) / v.s;
      const lx = Math.min(w.x + 12, maxX);
      const ly = Math.max(w.y - 40, minY);
      const label: SketchLabel =
        t === "tie"
          ? { id: newId("l"), x: lx, y: ly, anchor: anchor?.id, ref: knowns[0]?.id ?? UNKNOWN_REF }
          : { id: newId("l"), x: Math.min(w.x, maxX), y: Math.max(w.y - 14, minY), text: "" };
      onChange(upsertLabel(sketch, label));
      setEditing(label.id);
    }
  };

  const onPointerMove = (e: RPointerEvent<SVGSVGElement>) => {
    const p = pointers.current.get(e.pointerId);
    if (!p) return;
    const { sx, sy } = local(e);
    p.x = sx;
    p.y = sy;
    const g = gesture.current;
    if (!g) return;
    const v = viewRef.current;

    if (g.kind === "pinch") {
      const a = pointers.current.get(g.ids[0]);
      const b = pointers.current.get(g.ids[1]);
      if (!a || !b) return;
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const cx = (a.x + b.x) / 2;
      const cy = (a.y + b.y) / 2;
      const z = zoomAt(g.view, g.cx, g.cy, dist / Math.max(g.dist, 1));
      setView({ ...z, x: z.x + cx - g.cx, y: z.y + cy - g.cy });
      return;
    }
    if ("pointer" in g && g.pointer !== e.pointerId) return;

    if (g.kind === "ink") {
      // Coalesced events give every sample the device reported, for smooth fast strokes.
      const samples = e.nativeEvent.getCoalescedEvents?.() ?? [];
      const evs = samples.length ? samples : [e.nativeEvent];
      for (const ev of evs) {
        if (g.points.length >= MAX_POINTS * 2) break;
        const l = local(ev);
        const w = toWorld(v, l.sx, l.sy);
        g.points.push(w.x, w.y);
      }
      setLive(pathData({ id: "", tool: g.tool, color: "ink", width: 1, points: g.points }));
    } else if (g.kind === "shape") {
      const w = toWorld(v, sx, sy);
      let { x: x1, y: y1 } = w;
      if (e.shiftKey && g.tool === "line") {
        // Snap to 15° steps, as with a set square.
        const ang = Math.round(Math.atan2(y1 - g.y0, x1 - g.x0) / (Math.PI / 12)) * (Math.PI / 12);
        const len = Math.hypot(x1 - g.x0, y1 - g.y0);
        x1 = g.x0 + len * Math.cos(ang);
        y1 = g.y0 + len * Math.sin(ang);
      }
      g.x1 = x1;
      g.y1 = y1;
      setLive(pathData({ id: "", tool: g.tool, color: "ink", width: 1, points: [g.x0, g.y0, x1, y1] }));
    } else if (g.kind === "pan") {
      setView({ ...g.view, x: g.view.x + sx - g.sx, y: g.view.y + sy - g.sy });
    } else if (g.kind === "erase") {
      const w = toWorld(v, sx, sy);
      setDraft((d) => {
        const base = d ?? sketch;
        const hit = hitStroke(base.strokes, w.x, w.y, 8 / v.s);
        return hit ? eraseStroke(base, hit.id) : base;
      });
    } else if (g.kind === "move-stroke" || g.kind === "move-label") {
      const w = toWorld(v, sx, sy);
      const dx = w.x - g.wx;
      const dy = w.y - g.wy;
      g.wx = w.x;
      g.wy = w.y;
      setDraft((d) => {
        const base = d ?? sketch;
        if (g.kind === "move-stroke") return moveStroke(base, g.id, dx, dy);
        return { ...base, labels: base.labels.map((l) => (l.id === g.id ? { ...l, x: l.x + dx, y: l.y + dy } : l)) };
      });
    }
  };

  const finish = (e: RPointerEvent<SVGSVGElement>, cancelled = false) => {
    pointers.current.delete(e.pointerId);
    const g = gesture.current;
    if (!g) return;
    if (g.kind === "pinch") {
      if (pointers.current.size === 0 || !g.ids.includes(e.pointerId)) return;
      gesture.current = null; // lifting one finger ends the pinch; the other does nothing until lifted
      return;
    }
    if (g.pointer !== e.pointerId) return;
    gesture.current = null;
    setLive("");
    if (cancelled) {
      setDraft(null);
      return;
    }
    if (g.kind === "ink") {
      const st: Stroke = { id: newId("s"), tool: g.tool, color: colorFor(g.tool), width: widthFor(g.tool), points: decimate(g.points, 0.75 / viewRef.current.s) };
      onChange(addStroke(sketch, st));
    } else if (g.kind === "shape") {
      if (Math.hypot(g.x1 - g.x0, g.y1 - g.y0) * viewRef.current.s < 3) return; // a click, not a shape
      onChange(addStroke(sketch, { id: newId("s"), tool: g.tool, color: colorFor(g.tool), width: widthFor(g.tool), points: [g.x0, g.y0, g.x1, g.y1] }));
    } else if (g.kind === "erase" || g.kind === "move-stroke" || g.kind === "move-label") {
      if (draft && draft !== sketch) onChange(draft);
      setDraft(null);
    }
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      if (editing) setEditing(null);
      else if (expanded) setExpanded(false);
      wrapRef.current?.focus();
      return;
    }
    if ((e.target as HTMLElement).closest("input, textarea, select")) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if ((e.key === "Delete" || e.key === "Backspace") && editing) {
      onChange(removeLabel(sketch, editing));
      setEditing(null);
      return;
    }
    if (e.key === "0") {
      fit();
      return;
    }
    const t = TOOLS.find((x) => x.key === e.key.toLowerCase());
    if (t) {
      e.preventDefault();
      setTool(t.id);
    }
  };

  const fit = () => {
    const el = wrapRef.current;
    if (el) setView(fitView(shown, el.clientWidth, el.clientHeight));
  };

  const strokeEls = useMemo(
    () =>
      shown.strokes.map((st) => (
        <path
          key={st.id}
          d={pathData(st)}
          fill="none"
          stroke={css(st.color)}
          strokeWidth={st.width}
          strokeOpacity={st.tool === "highlighter" ? 0.45 : 1}
          strokeLinecap="round"
          strokeLinejoin="round"
          style={st.tool === "highlighter" ? { mixBlendMode: "multiply" } : undefined}
        />
      )),
    [shown.strokes],
  );

  const labelText = (l: SketchLabel): { main: string; sub?: string } => {
    if (l.ref === UNKNOWN_REF) return { main: answer ? `? = ${answer}` : "?", sub: want };
    const k = knowns.find((x) => x.id === l.ref);
    if (k) return { main: `${k.value} ${k.unit}`.trim(), sub: k.label };
    return { main: l.text || "…" };
  };

  const editingLabel = shown.labels.find((l) => l.id === editing);

  return (
    <div className={`sketchpad${expanded ? " is-expanded" : ""}`} onKeyDown={onKeyDown}>
      <div className="ink-toolbar" role="toolbar" aria-label="Drawing tools">
        {TOOLS.map((t) => (
          <button
            key={t.id}
            type="button"
            className="tool"
            aria-pressed={tool === t.id}
            title={`${t.name} (${t.key === " " ? "middle-drag" : t.key.toUpperCase()})`}
            aria-label={t.name}
            onClick={() => setTool(t.id)}
          >
            <span aria-hidden>{t.icon}</span>
          </button>
        ))}
        <span className="tool-sep" />
        {COLORS.map((c) => (
          <button
            key={c.id}
            type="button"
            className="swatch"
            aria-pressed={color === c.id}
            aria-label={c.name}
            title={c.name}
            style={{ background: c.css }}
            onClick={() => setColor(c.id)}
          />
        ))}
        <span className="tool-sep" />
        <button type="button" className="tool" title="Fit the drawing (0)" aria-label="Fit the drawing" onClick={fit}>⤢</button>
        <button type="button" className="tool" title="Zoom in" aria-label="Zoom in" onClick={() => setView((v) => zoomAt(v, (wrapRef.current?.clientWidth ?? 0) / 2, (wrapRef.current?.clientHeight ?? 0) / 2, 1.25))}>+</button>
        <button type="button" className="tool" title="Zoom out" aria-label="Zoom out" onClick={() => setView((v) => zoomAt(v, (wrapRef.current?.clientWidth ?? 0) / 2, (wrapRef.current?.clientHeight ?? 0) / 2, 0.8))}>−</button>
        <button type="button" className="tool" title={expanded ? "Back to the board (Esc)" : "Full drafting table"} aria-label={expanded ? "Back to the board" : "Open the full drafting table"} onClick={() => setExpanded((x) => !x)}>
          {expanded ? "⤡" : "⛶"}
        </button>
        <span className="tool-hint">{hintFor(tool)}</span>
      </div>

      <div ref={wrapRef} className="ink-surface" tabIndex={0} aria-label="Drawing area. Use the toolbar or keys P, H, L, R, O, N, T, V, E.">
        <svg
          ref={svgRef}
          className={`ink-svg tool-${tool}`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={(e) => finish(e)}
          onPointerCancel={(e) => finish(e, true)}
          role="img"
          aria-label={`Your drawing: ${shown.strokes.length} marks, ${shown.labels.length} labels`}
        >
          <defs>
            <pattern id="ink-grid" width={24 * view.s} height={24 * view.s} patternUnits="userSpaceOnUse" x={view.x} y={view.y}>
              <circle cx={1} cy={1} r={1} fill="var(--ll-rule-blue)" opacity={0.6} />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#ink-grid)" />
          <g transform={`translate(${view.x} ${view.y}) scale(${view.s})`}>
            {strokeEls}
            <path ref={liveRef} fill="none" strokeLinecap="round" strokeLinejoin="round" />
            {shown.labels.map((l) => {
              const { main, sub } = labelText(l);
              const anchor = l.anchor ? shown.strokes.find((s) => s.id === l.anchor) : undefined;
              const w = Math.max(main.length, (sub ?? "").length * 0.75) * 8.6 + 18;
              const h = sub ? 38 : 26;
              const target = anchor ? closestOnStroke(anchor, l.x + w / 2, l.y + h / 2) : null;
              const tied = l.ref !== undefined;
              return (
                <g key={l.id} className={`ink-label${editing === l.id ? " is-editing" : ""}`}>
                  {target && (
                    <line x1={l.x + w / 2} y1={l.y + h} x2={target.x} y2={target.y} stroke="var(--ll-marker)" strokeWidth={1.4} strokeDasharray="4 3" />
                  )}
                  {target && <circle cx={target.x} cy={target.y} r={3} fill="var(--ll-marker)" />}
                  <rect x={l.x} y={l.y} width={w} height={h} rx={3} fill={tied ? (l.ref === UNKNOWN_REF ? "var(--ll-sticky-orange)" : "var(--ll-sticky-blue)") : "var(--ll-sticky-yellow)"} stroke="var(--ll-ink)" strokeWidth={1.2} />
                  <text x={l.x + 9} y={l.y + 18} fontSize={15} fill="var(--ll-ink)">{main}</text>
                  {sub && <text x={l.x + 9} y={l.y + 32} fontSize={11} fill="var(--ll-pencil-text)">{sub}</text>}
                </g>
              );
            })}
          </g>
        </svg>

        {editingLabel && (
          <LabelEditor
            label={editingLabel}
            view={view}
            bounds={{ w: wrapRef.current?.clientWidth ?? 600, h: wrapRef.current?.clientHeight ?? 380 }}
            knowns={knowns}
            want={want}
            onChange={(l) => onChange(upsertLabel(sketch, l))}
            onKnown={onKnown}
            onRemove={() => {
              onChange(removeLabel(sketch, editingLabel.id));
              setEditing(null);
            }}
            onClose={() => setEditing(null)}
          />
        )}
        {shown.strokes.length === 0 && shown.labels.length === 0 && (
          <p className="ink-empty">Draw the problem. Then use <strong>#</strong> to tie a number to a mark.</p>
        )}
      </div>
    </div>
  );
}

function hitLabel(labels: SketchLabel[], x: number, y: number): SketchLabel | undefined {
  for (let i = labels.length - 1; i >= 0; i--) {
    const l = labels[i];
    if (x >= l.x && x <= l.x + 150 && y >= l.y && y <= l.y + 38) return l;
  }
  return undefined;
}

function hintFor(tool: Tool): string {
  switch (tool) {
    case "line":
      return "Drag a straight line. Shift snaps to 15°.";
    case "rect":
      return "Drag a rectangle corner to corner.";
    case "circle":
      return "Like a compass: press at the centre, drag out the radius.";
    case "tie":
      return "Click a mark to tie one of your numbers to it.";
    case "text":
      return "Click to write a note.";
    case "move":
      return "Drag a mark or label. Labels follow their marks.";
    case "eraser":
      return "Drag over marks to erase them.";
    case "pan":
      return "Drag to move around. Pinch or Ctrl+scroll to zoom.";
    default:
      return "";
  }
}

function LabelEditor({
  label,
  view,
  bounds,
  knowns,
  want,
  onChange,
  onKnown,
  onRemove,
  onClose,
}: {
  label: SketchLabel;
  view: View;
  bounds: { w: number; h: number };
  knowns: Known[];
  want: string;
  onChange: (l: SketchLabel) => void;
  onKnown: (id: string, value: string, unit: string) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  // Keep the editor inside the drawing area.
  const left = Math.min(label.x * view.s + view.x, bounds.w - 252);
  const top = Math.min((label.y + 44) * view.s + view.y, bounds.h - 150);
  const isText = label.ref === undefined;
  const k = knowns.find((x) => x.id === label.ref);
  return (
    <div className="label-editor" style={{ left: Math.max(4, left), top: Math.max(4, top) }} role="dialog" aria-label="Edit label">
      {isText ? (
        <input autoFocus aria-label="Note text" value={label.text ?? ""} maxLength={200} onChange={(e) => onChange({ ...label, text: e.target.value })} onKeyDown={(e) => e.key === "Enter" && onClose()} />
      ) : (
        <>
          <label className="le-row">
            This mark is
            <select aria-label="Which number this mark shows" value={label.ref} onChange={(e) => onChange({ ...label, ref: e.target.value })}>
              {knowns.map((x) => (
                <option key={x.id} value={x.id}>{x.label}</option>
              ))}
              <option value={UNKNOWN_REF}>? the unknown: {want}</option>
            </select>
          </label>
          {k && (
            <div className="le-row">
              <input aria-label={`Amount for ${k.label}`} className="num" inputMode="decimal" value={k.value} onChange={(e) => onKnown(k.id, e.target.value, k.unit)} />
              <input aria-label={`Unit for ${k.label}`} className="unit" value={k.unit} onChange={(e) => onKnown(k.id, k.value, e.target.value)} />
            </div>
          )}
        </>
      )}
      <div className="le-actions">
        <button type="button" className="linkish" onClick={onRemove}>Remove</button>
        <button type="button" className="btn" onClick={onClose}>Done</button>
      </div>
    </div>
  );
}
