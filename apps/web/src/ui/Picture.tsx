// Pictures drawn only from the engine's numbers.
// The Greek way: lengths are line segments, products are rectangles, a ratio is two bars
// that grow by the same factor. Labels show the engine's own text; '?' until the user
// asks to check, so a picture can guide without giving the answer away.
//
// Some pictures can be pushed: a known that feeds a bar gets a grip at the bar's end, and
// dragging it changes the known (as if it were dragged in the table). The pushed bar follows
// the hand at once, drawn from the known itself; everything the engine works out from it
// (the answer's bar, the labels) follows when the engine has recalculated.
import { useRef } from "react";
import type { Picture as PictureData, QuantityOut } from "../engine/protocol";
import { MathPicture } from "./MathPicture";
import { BLUE, Bar, Frame, GREEN, INK, MARK, PAD, PAPER, SOFT, Text, W } from "./pictureKit";
import { nudged, scrubbable, stepsFor, type Scrubbable } from "../model/scrub";

/** A known that feeds this picture, by the role it plays in the step. */
export interface Handle {
  knownId: string;
  label: string;
  value: string; // the known as it is now (ahead of the engine while it's being dragged)
  used: string; // the value the engine used, as the engine wrote it
}
export type Handles = Partial<Record<string, Handle>>;
export type OnHandle = (knownId: string, value: string, undoable: boolean) => void;

type Q = QuantityOut;
const n = (q: Q | undefined) => (q ? Number(q.value) : 0);

/** How to split the start into equal pieces so the change is a whole number of pieces. */
export function equalParts(original: number, change: number): number {
  const r = Math.abs(change) / original;
  if (r === 0) return 4;
  const inv = 1 / r;
  const k = Math.round(inv);
  if (k >= 2 && k <= 12 && Math.abs(inv - k) < 1e-9) return k;
  return 10;
}

/** A grip at the end of a bar. Dragging it steps the known the same way dragging the amount in
 *  the table does, at the picture's own scale: one unit of the known is `perUnit` across. */
function Grip({ cx, cy, len, axis = "x", perUnit, handle, onHandle }: { cx: number; cy: number; len: number; axis?: "x" | "y"; perUnit: number; handle: Handle; onHandle: OnHandle }) {
  const drag = useRef<{ id: number; at: number; s: Scrubbable; px: number; k: number; changed: boolean } | null>(null);
  const across = axis === "x"; // a grip dragged sideways stands upright at the end of its bar
  const [pw, ph] = across ? [9, len] : [len, 9];
  const [hw, hh] = across ? [44, len + 26] : [len + 26, 44];
  const stop = (el: SVGGElement) => {
    const d = drag.current;
    drag.current = null;
    el.classList.remove("is-dragging");
    document.documentElement.classList.remove("is-scrubbing", "is-scrubbing-y");
    if (d && el.hasPointerCapture(d.id)) el.releasePointerCapture(d.id);
  };
  return (
    <g
      className="grip"
      data-axis={axis}
      aria-hidden
      onPointerDown={(e) => {
        const s = scrubbable(handle.value);
        const svg = e.currentTarget.ownerSVGElement;
        if (!s || !svg || e.button !== 0) return;
        e.preventDefault();
        (document.activeElement as HTMLElement | null)?.blur?.(); // so Ctrl+Z afterwards undoes the drag
        const screen = svg.getBoundingClientRect().width / W;
        drag.current = { id: e.pointerId, at: across ? e.clientX : e.clientY, s, px: perUnit * screen * s.step, k: 0, changed: false };
        e.currentTarget.setPointerCapture(e.pointerId);
        e.currentTarget.classList.add("is-dragging");
        document.documentElement.classList.add(across ? "is-scrubbing" : "is-scrubbing-y");
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d || d.id !== e.pointerId) return;
        const k = stepsFor((across ? e.clientX : e.clientY) - d.at, d.px);
        if (k === d.k) return;
        onHandle(handle.knownId, nudged(d.s, k), !d.changed); // one drag, one undo
        d.k = k;
        d.changed = true;
      }}
      onPointerUp={(e) => stop(e.currentTarget)}
      onPointerCancel={(e) => stop(e.currentTarget)}
    >
      <title>{`Drag to change ${handle.label}`}</title>
      <rect className="grip-hit" x={cx - hw / 2} y={cy - hh / 2} width={hw} height={hh} />
      <rect className="grip-pill" x={cx - pw / 2} y={cy - ph / 2} width={pw} height={ph} rx={4.5} />
    </g>
  );
}

/** A what-if being tried: how to name the original numbers and the tried ones on the picture. */
export interface Legend {
  original: string; // "original 3.6 m"
  trying: string; // "trying 4.0 m"
}

/** Quiet marks where the original numbers put things: a dashed pencil line, never a fill. */
function GhostTick({ x, y1, y2 }: { x: number; y1: number; y2: number }) {
  return <line className="ghost" x1={x} y1={y1} x2={x} y2={y2} stroke={SOFT} strokeWidth={2} strokeDasharray="4 3" />;
}

function LegendRow({ y, legend, tryColor }: { y: number; legend: Legend; tryColor: string }) {
  return (
    <g className="legend">
      <line x1={PAD} y1={y - 5} x2={PAD + 24} y2={y - 5} stroke={SOFT} strokeWidth={2} strokeDasharray="4 3" />
      <Text x={PAD + 30} y={y} size={14} fill={SOFT}>{legend.original}</Text>
      <line x1={W / 2} y1={y - 5} x2={W / 2 + 24} y2={y - 5} stroke={tryColor} strokeWidth={2.5} />
      <Text x={W / 2 + 30} y={y} size={14} fill={INK}>{legend.trying}</Text>
    </g>
  );
}

export function Picture({ data, reveal, title, handles, onHandle, base, legend }: { data: PictureData; reveal: boolean; title: string; handles?: Handles; onHandle?: OnHandle; base?: PictureData; legend?: Legend }) {
  const show = (q: Q | undefined) => (reveal && q ? q.display : "?");
  const span = W - PAD * 2 - 150; // leave room for labels on the right
  // While a what-if is tried: the same picture worked out from the original numbers. Its marks
  // are drawn quietly beside the moving ones, and a legend names the two.
  const b = base && legend && base.type === data.type ? base : undefined;
  const LEGEND = 28; // the room the legend takes at the foot of a picture
  const differs = (x: number, x0: number) => !!b && Math.abs(x - x0) > 1e-9;
  // A role can be pushed when a plain-number known feeds it as is (no unit conversion in between).
  const pushable = (role: string, q: Q | undefined): Handle | undefined => {
    const h = handles?.[role];
    return h && onHandle && q && scrubbable(h.value) && Number(h.used) === n(q) ? h : undefined;
  };
  // The pushed value is drawn from the known itself, so the bar keeps up with the hand.
  const live = (role: string, q: Q | undefined) => {
    const h = pushable(role, q);
    return h ? Number(h.value) : n(q);
  };
  const grip = (role: string, q: Q | undefined, at: { cx: number; cy: number; len: number; axis?: "x" | "y" }, perUnit: number) => {
    const h = pushable(role, q);
    return h && onHandle && perUnit > 0 && Number.isFinite(perUnit) ? <Grip key={`grip-${role}`} {...at} perUnit={perUnit} handle={h} onHandle={onHandle} /> : null;
  };
  switch (data.type) {
    case "ratio_table": {
      const rows = data.rows as { count: Q; amount: Q }[];
      // Roles are those of the scale step: row 1 is from_count and amount, row 2 is to_count and
      // the answer. Rate tables (times, share) have their own roles and get no grips.
      const counts = rows.map((r, i) => live(i === 0 ? "from_count" : "to_count", r.count));
      const amounts = rows.map((r, i) => (i === 0 ? live("amount", r.amount) : n(r.amount)));
      const rows0 = b ? (b.rows as { count: Q; amount: Q }[]) : [];
      const counts0 = rows0.map((r) => n(r.count));
      const amounts0 = rows0.map((r) => n(r.amount));
      // The known amount keeps half the bar space while the answer is up to twice it, so pushing
      // the new count grows the answer's bar instead of shrinking the known one.
      const area = span * 0.55;
      const perA = area / Math.max(2 * amounts[0], ...amounts.slice(1), ...(b ? [2 * amounts0[0], ...amounts0.slice(1)] : []), 1e-9);
      const maxC = Math.max(...counts, ...counts0, 1);
      const box = Math.min(18, (span * 0.4) / maxC);
      const ghosts = rows.some((_, i) => differs(counts[i], counts0[i]) || differs(amounts[i], amounts0[i]));
      return (
        <Frame h={150 + (ghosts ? LEGEND : 0)} title={title}>
          {rows.map((r, i) => {
            const y = 26 + i * 62;
            const count = counts[i];
            const drawBoxes = Number.isInteger(count) && count > 0 && count <= 30;
            const known = i === 0;
            const countEnd = drawBoxes ? count * box : (count / maxC) * span * 0.4;
            const amountW = amounts[i] * perA;
            const count0End = drawBoxes ? counts0[i] * box : (counts0[i] / maxC) * span * 0.4;
            return (
              <g key={i}>
                {drawBoxes ? (
                  Array.from({ length: count }, (_, j) => (
                    <rect key={j} x={PAD + j * box} y={y} width={box - 3} height={box - 3} fill={known ? "var(--ll-sticky-yellow)" : "var(--ll-sticky-orange)"} stroke={INK} strokeWidth={1.2} />
                  ))
                ) : (
                  <Bar x={PAD} y={y} w={countEnd} fill="var(--ll-sticky-yellow)" />
                )}
                {differs(count, counts0[i]) && <GhostTick x={PAD + count0End - (drawBoxes ? 1.5 : 0)} y1={y - 5} y2={y + (drawBoxes ? box : 26)} />}
                <Text x={PAD} y={y + 38} size={13} fill={SOFT}>{r.count.display}</Text>
                <Bar x={PAD + span * 0.45} y={y} w={amountW} fill={known ? BLUE : GREEN} label={known ? r.amount.display : show(r.amount)} />
                {differs(amounts[i], amounts0[i]) && <GhostTick x={PAD + span * 0.45 + amounts0[i] * perA} y1={y - 5} y2={y + 27} />}
                {grip(known ? "from_count" : "to_count", r.count, { cx: PAD + countEnd + (drawBoxes ? 3 : 0), cy: y + (drawBoxes ? (box - 3) / 2 : 11), len: Math.max(drawBoxes ? box + 4 : 26, 18) }, drawBoxes ? box : (span * 0.4) / maxC)}
                {known && grip("amount", r.amount, { cx: PAD + span * 0.45 + amountW, cy: y + 11, len: 30 }, perA)}
              </g>
            );
          })}
          <Text x={W - PAD} y={146} size={14} fill={MARK} anchor="end">same ratio: both grow × {reveal ? String(data.factor) : "?"}</Text>
          {ghosts && legend && <LegendRow y={146 + LEGEND} legend={legend} tryColor={INK} />}
        </Frame>
      );
    }
    case "percent_bar": {
      const o = live("original", data.original as Q);
      const nw = live("new", data.new as Q);
      const change = nw - o; // the shape of the bars; every number printed is the engine's
      const o0 = b ? n(b.original as Q) : o;
      const nw0 = b ? n(b.new as Q) : nw;
      const ghosts = differs(o, o0) || differs(nw, nw0);
      // The start keeps two thirds of the space, so pushing the end past it grows the end bar.
      const scale = span / Math.max(1.5 * o, nw, ...(b ? [o0, nw0] : []), 1e-9);
      const eo = n(data.original as Q);
      const ec = n(data.change as Q);
      const parts = equalParts(eo, ec);
      const piece = (o / parts) * scale;
      return (
        <Frame h={170 + (ghosts ? LEGEND : 0)} title={title}>
          {ghosts && legend && <LegendRow y={166 + LEGEND} legend={legend} tryColor={INK} />}
          {differs(o, o0) && <GhostTick x={PAD + o0 * scale} y1={22} y2={58} />}
          {differs(nw, nw0) && <GhostTick x={PAD + nw0 * scale} y1={86} y2={120} />}
          <Text x={PAD} y={20} size={13} fill={SOFT}>start, cut into {parts} equal pieces</Text>
          {Array.from({ length: parts }, (_, j) => (
            <rect key={j} x={PAD + j * piece} y={28} width={piece} height={24} fill={BLUE} stroke={INK} strokeWidth={1.2} />
          ))}
          <Text x={PAD + o * scale + 10} y={45}>{(data.original as Q).display}</Text>
          <Text x={PAD} y={84} size={13} fill={SOFT}>end</Text>
          <Bar x={PAD} y={92} w={Math.min(o, nw) * scale} fill={BLUE} />
          {change > 0 && <Bar x={PAD + o * scale} y={92} w={change * scale} fill={MARK} />}
          {change < 0 && <rect x={PAD + nw * scale} y={92} width={-change * scale} height={22} fill="url(#hatch)" stroke={INK} strokeDasharray="4 3" />}
          <Text x={PAD + Math.max(o, nw) * scale + 10} y={108}>{(data.new as Q).display}</Text>
          {grip("original", data.original as Q, { cx: PAD + o * scale, cy: 40, len: 32 }, scale)}
          {grip("new", data.new as Q, { cx: PAD + nw * scale, cy: 103, len: 30 }, scale)}
          <Text x={PAD} y={150} size={15} fill={MARK}>
            {reveal
              ? `the change is ${(Math.abs(ec) / (eo / parts)).toFixed(Number.isInteger(Math.abs(ec) / (eo / parts)) ? 0 : 2)} of those ${parts} pieces`
              : `how many of the ${parts} pieces is the change?`}
          </Text>
        </Frame>
      );
    }
    case "rectangle": {
      const L = live("length", data.length as Q);
      const Wd = live("width", data.width as Q);
      const L0 = b ? n(b.length as Q) : L;
      const W0 = b ? n(b.width as Q) : Wd;
      const ghost = differs(L, L0) || differs(Wd, W0);
      const maxW = span + 60;
      const maxH = 150;
      // Room for both while a what-if is tried, so the original outline never falls off the page.
      const s = Math.min(maxW / Math.max(L, ghost ? L0 : 0), maxH / Math.max(Wd, ghost ? W0 : 0));
      const w = L * s;
      const h = Wd * s;
      const tall = ghost ? Math.max(h, W0 * s) : h;
      const grid = Number.isInteger(L) && Number.isInteger(Wd) && L <= 24 && Wd <= 24;
      return (
        <Frame h={tall + 60 + (ghost ? LEGEND : 0)} title={title}>
          <rect x={PAD} y={24} width={w} height={h} fill="var(--ll-check)" stroke={INK} strokeWidth={1.6} />
          {grid &&
            Array.from({ length: L - 1 }, (_, i) => <line key={`v${i}`} x1={PAD + (i + 1) * s} y1={24} x2={PAD + (i + 1) * s} y2={24 + h} stroke="var(--ll-check-rule)" strokeWidth={0.8} />)}
          {grid &&
            Array.from({ length: Wd - 1 }, (_, i) => <line key={`h${i}`} x1={PAD} y1={24 + (i + 1) * s} x2={PAD + w} y2={24 + (i + 1) * s} stroke="var(--ll-check-rule)" strokeWidth={0.8} />)}
          {ghost && <rect className="ghost" x={PAD} y={24} width={L0 * s} height={W0 * s} fill="none" stroke={SOFT} strokeWidth={2} strokeDasharray="6 4" />}
          <Text x={PAD + w / 2} y={16} anchor="middle">{(data.length as Q).display}</Text>
          <Text x={PAD + w + 12} y={24 + h / 2 + 5}>{(data.width as Q).display}</Text>
          <Text x={PAD + w / 2} y={24 + tall + 30} anchor="middle" fill={MARK}>area {show(data.area as Q)}</Text>
          {ghost && legend && <LegendRow y={24 + tall + 30 + LEGEND} legend={legend} tryColor={INK} />}
          {grip("length", data.length as Q, { cx: PAD + w, cy: 24 + h / 2, len: Math.min(34, h) }, s)}
          {grip("width", data.width as Q, { cx: PAD + w / 2, cy: 24 + h, len: Math.min(34, w), axis: "y" }, s)}
        </Frame>
      );
    }
    case "take_away": {
      const whole = n(data.whole as Q);
      const part = n(data.part as Q);
      const whole0 = b ? n(b.whole as Q) : whole;
      const part0 = b ? n(b.part as Q) : part;
      const ghosts = differs(whole, whole0) || differs(part, part0);
      const s = span / Math.max(whole, part, ...(ghosts ? [whole0, part0] : []), 1);
      const left0 = Math.max(whole0 - part0, 0);
      return (
        <Frame h={100 + (ghosts ? LEGEND : 0)} title={title}>
          <Bar x={PAD} y={20} w={whole * s} fill={BLUE} label={(data.whole as Q).display} />
          <rect x={PAD + Math.max(whole - part, 0) * s} y={20} width={Math.min(part, whole) * s} height={22} fill="url(#hatch)" stroke={INK} strokeWidth={1.4} />
          {/* where the original numbers left off: what was left ended here */}
          {ghosts && Math.abs(left0 - Math.max(whole - part, 0)) > 1e-9 && <GhostTick x={PAD + left0 * s} y1={12} y2={50} />}
          {differs(whole, whole0) && <GhostTick x={PAD + whole0 * s} y1={12} y2={50} />}
          <Text x={PAD + Math.max(whole - part, 0) * s + 4} y={62} size={13} fill={SOFT}>take away {(data.part as Q).display}</Text>
          <Text x={PAD} y={88} fill={MARK}>left: {show(data.rest as Q)}</Text>
          {ghosts && legend && <LegendRow y={88 + LEGEND} legend={legend} tryColor={INK} />}
        </Frame>
      );
    }
    case "bar_parts": {
      const parts = data.parts as Q[];
      const total = n(data.total as Q);
      const total0 = b ? n(b.total as Q) : total;
      const ghost = differs(total, total0);
      const s = span / Math.max(total, ghost ? total0 : 0, 1);
      let x = PAD;
      const fills = [BLUE, "var(--ll-sticky-yellow)", GREEN, "var(--ll-sticky-pink)"];
      return (
        <Frame h={96 + (ghost ? LEGEND : 0)} title={title}>
          {ghost && <GhostTick x={PAD + total0 * s} y1={12} y2={52} />}
          {ghost && legend && <LegendRow y={88 + LEGEND} legend={legend} tryColor={INK} />}
          {parts.map((p, i) => {
            const w = n(p) * s;
            const el = (
              <g key={i}>
                <rect x={x} y={20} width={w} height={24} fill={fills[i % fills.length]} stroke={INK} strokeWidth={1.3} />
                <Text x={x + w / 2} y={64} size={13} anchor="middle" fill={SOFT}>{p.display}</Text>
              </g>
            );
            x += w;
            return el;
          })}
          <Text x={x + 8} y={37} fill={MARK}>{show(data.total as Q)}</Text>
        </Frame>
      );
    }
    case "groups": {
      const count = n(data.count as Q);
      const each = n(data.each as Q);
      const rows = Number.isInteger(count) && count <= 10 ? count : 1;
      const s = span / Math.max(each, 1);
      return (
        <Frame h={30 + rows * 30 + 30} title={title}>
          {Array.from({ length: rows }, (_, i) => (
            <Bar key={i} x={PAD} y={16 + i * 30} w={each * s} fill={i % 2 ? GREEN : BLUE} label={i === 0 ? (data.each as Q).display : undefined} />
          ))}
          <Text x={PAD} y={16 + rows * 30 + 22} fill={MARK}>{(data.count as Q).display} of them: {show(data.total as Q)}</Text>
        </Frame>
      );
    }
    case "sharing": {
      const by = n(data.by as Q);
      const parts = Number.isInteger(by) && by <= 24 ? by : 10;
      const piece = span / parts;
      return (
        <Frame h={100} title={title}>
          {Array.from({ length: parts }, (_, j) => (
            <rect key={j} x={PAD + j * piece} y={20} width={piece} height={26} fill={j === 0 ? MARK : BLUE} stroke={INK} strokeWidth={1.2} />
          ))}
          <Text x={PAD + span + 8} y={38}>{(data.total as Q).display}</Text>
          <Text x={PAD} y={70} size={13} fill={SOFT}>shared by {(data.by as Q).display}</Text>
          <Text x={PAD} y={92} fill={MARK}>one share: {show(data.each as Q)}</Text>
        </Frame>
      );
    }
    case "packs": {
      const need = live("need", data.need as Q);
      const per = live("per_pack", data.per_pack as Q);
      const packs = Number(data.packs);
      // Until it's checked, only one pack is drawn: a full row could simply be counted.
      const drawn = Number.isFinite(packs) && packs > 0 && packs <= 40 ? (reveal ? packs : 1) : 0;
      const need0 = b ? n(b.need as Q) : need;
      const per0 = b ? n(b.per_pack as Q) : per;
      const ghosts = differs(need, need0) || differs(per, per0);
      const s = span / Math.max(drawn * per, reveal ? need : need * 1.1, ...(ghosts ? [need0] : []), 1e-9);
      return (
        <Frame h={120 + (ghosts ? LEGEND : 0)} title={title}>
          {Array.from({ length: drawn }, (_, j) => (
            <rect key={j} x={PAD + j * per * s} y={30} width={Math.max(per * s - 2, 1)} height={30} fill={reveal ? "var(--ll-sticky-yellow)" : PAPER} stroke={INK} strokeWidth={1.2} strokeDasharray={reveal ? undefined : "4 3"} />
          ))}
          {/* where the original numbers put the line, and where one original box ended */}
          {differs(need, need0) && <GhostTick x={PAD + need0 * s} y1={24} y2={66} />}
          {differs(per, per0) && <GhostTick x={PAD + per0 * s - 1} y1={26} y2={64} />}
          {ghosts && legend && <LegendRow y={110 + LEGEND} legend={legend} tryColor={MARK} />}
          <line x1={PAD + need * s} y1={20} x2={PAD + need * s} y2={70} stroke={MARK} strokeWidth={2.5} />
          <Text x={PAD + need * s} y={16} size={13} anchor="middle" fill={MARK}>need {(data.need as Q).display}</Text>
          <Text x={PAD} y={88} size={13} fill={SOFT}>{reveal ? "each covers" : "one covers"} {(data.per_pack as Q).display}{reveal ? "" : ". How many reach the line?"}</Text>
          <Text x={PAD} y={110} fill={MARK}>whole ones to buy: {reveal ? String(packs) : "?"}{reveal && n(data.spare as Q) > 0 ? ` (spare ${(data.spare as Q).display})` : ""}</Text>
          {drawn > 0 && grip("per_pack", data.per_pack as Q, { cx: PAD + per * s - 1, cy: 45, len: 36 }, s)}
          {grip("need", data.need as Q, { cx: PAD + need * s, cy: 45, len: 44 }, s)}
        </Frame>
      );
    }
    case "part_of_whole": {
      const pct = Number(data.percent);
      const s = span;
      return (
        <Frame h={96} title={title}>
          <Bar x={PAD} y={20} w={s} fill={BLUE} label={(data.whole as Q).display} />
          <rect x={PAD} y={20} width={Math.min(pct, 100) / 100 * s} height={22} fill={MARK} stroke={INK} strokeWidth={1.4} />
          <Text x={PAD} y={64} size={13} fill={SOFT}>{data.ask === "percent" && !reveal ? "?" : String(data.percent)} out of every 100</Text>
          <Text x={PAD} y={88} fill={MARK}>that part: {data.ask === "percent" ? (data.part as Q).display : show(data.part as Q)}</Text>
        </Frame>
      );
    }
    case "fits": {
      const total = n(data.total as Q);
      const by = n(data.by as Q);
      const s = span / Math.max(total, 1);
      const times = reveal ? Math.min(Math.floor(total / Math.max(by, 1e-9)), 40) : 1; // more could be counted
      return (
        <Frame h={100} title={title}>
          <Bar x={PAD} y={20} w={total * s} fill={PAPER} label={(data.total as Q).display} />
          {Array.from({ length: times }, (_, j) => (
            <rect key={j} x={PAD + j * by * s} y={50} width={by * s - 2} height={16} fill={BLUE} stroke={INK} strokeWidth={1} />
          ))}
          <Text x={PAD} y={92} fill={MARK}>{(data.by as Q).display} fits {reveal ? String(data.times) : "?"} times</Text>
        </Frame>
      );
    }
    case "enough": {
      // Two bars from the same start. Which one reaches further is the answer, so until it's
      // checked only what's needed is drawn to length.
      const have = live("have", data.have as Q);
      const need = live("need", data.need as Q);
      const s = span / Math.max(have, need, 1e-9);
      const gap = Math.abs(have - need);
      const close = reveal && gap > 0 && gap * s < 30; // too small to see: look at the ends up close
      const [far, near] = [Math.max(have, need), Math.min(have, need)];
      const END = PAD + 210; // where the shorter one ends, up close
      const GAP = 120;
      const said = String(data.words).replace(/^(Yes|No), (with )?/, "");
      return (
        <Frame h={close ? 222 : 122} title={title}>
          <Bar x={PAD} y={16} w={need * s} fill={BLUE} label={`need ${(data.need as Q).display}`} />
          {reveal ? <Bar x={PAD} y={52} w={have * s} fill={GREEN} label={`have ${(data.have as Q).display}`} /> : <Text x={PAD} y={68} fill={SOFT}>have {(data.have as Q).display}: does it reach as far?</Text>}
          <line x1={PAD + need * s} y1={8} x2={PAD + need * s} y2={82} stroke={MARK} strokeWidth={1.8} strokeDasharray="4 3" />
          {reveal && !close && gap > 0 && <rect x={PAD + near * s} y={have < need ? 52 : 16} width={gap * s} height={22} fill="url(#hatch)" stroke={INK} strokeDasharray="4 3" />}
          {close && (
            <g>
              <Text x={PAD} y={120} size={13} fill={SOFT}>the ends, up close</Text>
              <rect x={PAD} y={130} width={need === far ? END + GAP - PAD : END - PAD} height={22} fill={BLUE} stroke={INK} strokeWidth={1.4} />
              <rect x={PAD} y={160} width={have === far ? END + GAP - PAD : END - PAD} height={22} fill={GREEN} stroke={INK} strokeWidth={1.4} />
              <Text x={PAD + 8} y={146} size={13}>need</Text>
              <Text x={PAD + 8} y={176} size={13}>have</Text>
              <rect x={END} y={have < need ? 160 : 130} width={GAP} height={22} fill="url(#hatch)" stroke={INK} strokeDasharray="4 3" />
              <Text x={END + GAP + 12} y={have < need ? 176 : 146} fill={MARK}>{said}</Text>
            </g>
          )}
          <Text x={PAD} y={close ? 210 : 108} fill={MARK}>{reveal ? String(data.words) : "is it enough? ?"}</Text>
          {grip("need", data.need as Q, { cx: PAD + need * s, cy: 27, len: 30 }, s)}
          {reveal && grip("have", data.have as Q, { cx: PAD + have * s, cy: 63, len: 30 }, s)}
        </Frame>
      );
    }
    case "convert":
      return (
        <Frame h={60} title={title}>
          <Text x={PAD} y={36} size={18}>{(data.from as Q).display} = {show(data.to as Q)}</Text>
        </Frame>
      );
    case "balance": {
      // The equation as a balance beam: both sides weigh the same, so whatever is done to one
      // side must be done to the other. The unknown's value shows once checked.
      const cx = W / 2;
      return (
        <Frame h={150} title={title}>
          <path d={`M${cx - 30} 136 L${cx} 96 L${cx + 30} 136 Z`} fill="var(--ll-sticky-yellow)" stroke={INK} strokeWidth={1.4} />
          <line x1={PAD + 20} y1={92} x2={W - PAD - 20} y2={92} stroke={INK} strokeWidth={2.2} />
          <line x1={PAD + 70} y1={92} x2={PAD + 70} y2={62} stroke={SOFT} strokeWidth={1.2} />
          <line x1={W - PAD - 70} y1={92} x2={W - PAD - 70} y2={62} stroke={SOFT} strokeWidth={1.2} />
          <rect x={PAD + 10} y={34} width={120} height={28} rx={3} fill={BLUE} stroke={INK} strokeWidth={1.3} />
          <rect x={W - PAD - 130} y={34} width={120} height={28} rx={3} fill={GREEN} stroke={INK} strokeWidth={1.3} />
          <Text x={PAD + 70} y={53} anchor="middle" size={14}>{String(data.left)}</Text>
          <Text x={W - PAD - 70} y={53} anchor="middle" size={14}>{String(data.right)}</Text>
          <Text x={cx} y={26} anchor="middle" size={15}>{reveal ? `${String(data.var)} = ${String(data.value)}` : `${String(data.var)} = ?`}</Text>
        </Frame>
      );
    }
    case "arithmetic": {
      const lines = (data.lines as string[]).slice(0, 6);
      return (
        <Frame h={34 + lines.length * 24 + 26} title={title}>
          <Text x={PAD} y={26} size={16}>{String(data.expr)}</Text>
          {lines.map((l, i) => (
            <Text key={i} x={PAD + 14} y={52 + i * 24} size={13} fill={SOFT}>{reveal || i < lines.length - 1 ? l : l.replace(/=[^=]*$/, "= ?")}</Text>
          ))}
          <Text x={PAD} y={52 + lines.length * 24 + 2} size={16}>= {reveal ? String(data.value) : "?"}</Text>
        </Frame>
      );
    }
    default:
      return <MathPicture data={data} reveal={reveal} title={title} />;
  }
}
