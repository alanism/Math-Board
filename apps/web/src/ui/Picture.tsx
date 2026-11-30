// Pictures drawn only from the engine's numbers.
// The Greek way: lengths are line segments, products are rectangles, a ratio is two bars
// that grow by the same factor. Labels show the engine's own text; '?' until the user
// asks to check, so a picture can guide without giving the answer away.
import type { ReactNode } from "react";
import type { Picture as PictureData, QuantityOut } from "../engine/protocol";

const W = 560;
const PAD = 16;
const INK = "var(--ll-ink)";
const SOFT = "var(--ll-pencil)";
const MARK = "var(--ll-marker)";
const BLUE = "var(--ll-sky)";
const GREEN = "var(--ll-grass)";
const PAPER = "var(--ll-paper)";

type Q = QuantityOut;
const n = (q: Q | undefined) => (q ? Number(q.value) : 0);

function Frame({ h, title, children }: { h: number; title: string; children: ReactNode }) {
  return (
    <svg viewBox={`0 0 ${W} ${h}`} role="img" aria-label={title} className="w-full h-auto" style={{ fontFamily: "var(--font-hand)" }}>
      <defs>
        <pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="6" stroke={SOFT} strokeWidth="1.4" />
        </pattern>
      </defs>
      {children}
    </svg>
  );
}

function Bar({ x, y, w, h = 22, fill = BLUE, label, dashed }: { x: number; y: number; w: number; h?: number; fill?: string; label?: string; dashed?: boolean }) {
  return (
    <g>
      <rect x={x} y={y} width={Math.max(w, 1)} height={h} fill={fill} stroke={INK} strokeWidth={1.4} strokeDasharray={dashed ? "4 3" : undefined} rx={1.5} />
      {label && (
        <text x={x + Math.max(w, 1) + 8} y={y + h / 2 + 5} fontSize="15" fill={INK}>
          {label}
        </text>
      )}
    </g>
  );
}

function Text({ x, y, children, size = 15, fill = INK, anchor = "start" }: { x: number; y: number; children: ReactNode; size?: number; fill?: string; anchor?: "start" | "middle" | "end" }) {
  return (
    <text x={x} y={y} fontSize={size} fill={fill} textAnchor={anchor}>
      {children}
    </text>
  );
}

/** How to split the start into equal pieces so the change is a whole number of pieces. */
export function equalParts(original: number, change: number): number {
  const r = Math.abs(change) / original;
  if (r === 0) return 4;
  const inv = 1 / r;
  const k = Math.round(inv);
  if (k >= 2 && k <= 12 && Math.abs(inv - k) < 1e-9) return k;
  return 10;
}

export function Picture({ data, reveal, title }: { data: PictureData; reveal: boolean; title: string }) {
  const show = (q: Q | undefined) => (reveal && q ? q.display : "?");
  const span = W - PAD * 2 - 150; // leave room for labels on the right
  switch (data.type) {
    case "ratio_table": {
      const rows = data.rows as { count: Q; amount: Q }[];
      const maxA = Math.max(...rows.map((r) => n(r.amount)), 1);
      const maxC = Math.max(...rows.map((r) => n(r.count)), 1);
      const box = Math.min(18, (span * 0.4) / maxC);
      return (
        <Frame h={150} title={title}>
          {rows.map((r, i) => {
            const y = 26 + i * 62;
            const count = n(r.count);
            const drawBoxes = Number.isInteger(count) && count <= 30;
            const known = i === 0;
            return (
              <g key={i}>
                {drawBoxes ? (
                  Array.from({ length: count }, (_, j) => (
                    <rect key={j} x={PAD + j * box} y={y} width={box - 3} height={box - 3} fill={known ? "var(--ll-sticky-yellow)" : "var(--ll-sticky-orange)"} stroke={INK} strokeWidth={1.2} />
                  ))
                ) : (
                  <Bar x={PAD} y={y} w={(count / maxC) * span * 0.4} fill="var(--ll-sticky-yellow)" />
                )}
                <Text x={PAD} y={y + 38} size={13} fill={SOFT}>{r.count.display}</Text>
                <Bar x={PAD + span * 0.45} y={y} w={(n(r.amount) / maxA) * span * 0.55} fill={known ? BLUE : GREEN} label={known ? r.amount.display : show(r.amount)} />
              </g>
            );
          })}
          <Text x={W - PAD} y={146} size={14} fill={MARK} anchor="end">same ratio: both grow × {reveal ? String(data.factor) : "?"}</Text>
        </Frame>
      );
    }
    case "percent_bar": {
      const o = n(data.original as Q);
      const nw = n(data.new as Q);
      const change = n(data.change as Q);
      const scale = span / Math.max(o, nw, 1);
      const parts = equalParts(o, change);
      const piece = (o / parts) * scale;
      return (
        <Frame h={170} title={title}>
          <Text x={PAD} y={20} size={13} fill={SOFT}>start, cut into {parts} equal pieces</Text>
          {Array.from({ length: parts }, (_, j) => (
            <rect key={j} x={PAD + j * piece} y={28} width={piece} height={24} fill={BLUE} stroke={INK} strokeWidth={1.2} />
          ))}
          <Text x={PAD + o * scale + 8} y={45}>{(data.original as Q).display}</Text>
          <Text x={PAD} y={84} size={13} fill={SOFT}>end</Text>
          <Bar x={PAD} y={92} w={Math.min(o, nw) * scale} fill={BLUE} />
          {change > 0 && <Bar x={PAD + o * scale} y={92} w={change * scale} fill={MARK} />}
          {change < 0 && <rect x={PAD + nw * scale} y={92} width={-change * scale} height={22} fill="url(#hatch)" stroke={INK} strokeDasharray="4 3" />}
          <Text x={PAD + Math.max(o, nw) * scale + 8} y={108}>{(data.new as Q).display}</Text>
          <Text x={PAD} y={150} size={15} fill={MARK}>
            {reveal
              ? `the change is ${(Math.abs(change) / (o / parts)).toFixed(Number.isInteger(Math.abs(change) / (o / parts)) ? 0 : 2)} of those ${parts} pieces`
              : `how many of the ${parts} pieces is the change?`}
          </Text>
        </Frame>
      );
    }
    case "rectangle": {
      const L = n(data.length as Q);
      const Wd = n(data.width as Q);
      const maxW = span + 60;
      const maxH = 150;
      const s = Math.min(maxW / L, maxH / Wd);
      const w = L * s;
      const h = Wd * s;
      const grid = Number.isInteger(L) && Number.isInteger(Wd) && L <= 24 && Wd <= 24;
      return (
        <Frame h={h + 60} title={title}>
          <rect x={PAD} y={24} width={w} height={h} fill="var(--ll-check)" stroke={INK} strokeWidth={1.6} />
          {grid &&
            Array.from({ length: L - 1 }, (_, i) => <line key={`v${i}`} x1={PAD + (i + 1) * s} y1={24} x2={PAD + (i + 1) * s} y2={24 + h} stroke="var(--ll-check-rule)" strokeWidth={0.8} />)}
          {grid &&
            Array.from({ length: Wd - 1 }, (_, i) => <line key={`h${i}`} x1={PAD} y1={24 + (i + 1) * s} x2={PAD + w} y2={24 + (i + 1) * s} stroke="var(--ll-check-rule)" strokeWidth={0.8} />)}
          <Text x={PAD + w / 2} y={16} anchor="middle">{(data.length as Q).display}</Text>
          <Text x={PAD + w + 8} y={24 + h / 2 + 5}>{(data.width as Q).display}</Text>
          <Text x={PAD + w / 2} y={24 + h + 26} anchor="middle" fill={MARK}>area {show(data.area as Q)}</Text>
        </Frame>
      );
    }
    case "take_away": {
      const whole = n(data.whole as Q);
      const part = n(data.part as Q);
      const s = span / Math.max(whole, part, 1);
      return (
        <Frame h={100} title={title}>
          <Bar x={PAD} y={20} w={whole * s} fill={BLUE} label={(data.whole as Q).display} />
          <rect x={PAD + Math.max(whole - part, 0) * s} y={20} width={Math.min(part, whole) * s} height={22} fill="url(#hatch)" stroke={INK} strokeWidth={1.4} />
          <Text x={PAD + Math.max(whole - part, 0) * s + 4} y={62} size={13} fill={SOFT}>take away {(data.part as Q).display}</Text>
          <Text x={PAD} y={88} fill={MARK}>left: {show(data.rest as Q)}</Text>
        </Frame>
      );
    }
    case "bar_parts": {
      const parts = data.parts as Q[];
      const total = n(data.total as Q);
      const s = span / Math.max(total, 1);
      let x = PAD;
      const fills = [BLUE, "var(--ll-sticky-yellow)", GREEN, "var(--ll-sticky-pink)"];
      return (
        <Frame h={96} title={title}>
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
      const need = n(data.need as Q);
      const per = n(data.per_pack as Q);
      const packs = Number(data.packs);
      const drawn = Number.isFinite(packs) && packs > 0 && packs <= 40 ? (reveal ? packs : Math.max(Math.ceil(need / per), 1)) : 0;
      const s = span / Math.max(drawn * per, need, 1);
      return (
        <Frame h={120} title={title}>
          {Array.from({ length: drawn }, (_, j) => (
            <rect key={j} x={PAD + j * per * s} y={30} width={per * s - 2} height={30} fill={reveal ? "var(--ll-sticky-yellow)" : PAPER} stroke={INK} strokeWidth={1.2} strokeDasharray={reveal ? undefined : "4 3"} />
          ))}
          <line x1={PAD + need * s} y1={20} x2={PAD + need * s} y2={70} stroke={MARK} strokeWidth={2.5} />
          <Text x={PAD + need * s} y={16} size={13} anchor="middle" fill={MARK}>need {(data.need as Q).display}</Text>
          <Text x={PAD} y={88} size={13} fill={SOFT}>each covers {(data.per_pack as Q).display}</Text>
          <Text x={PAD} y={110} fill={MARK}>whole ones to buy: {reveal ? String(packs) : "?"}{reveal && n(data.spare as Q) > 0 ? ` (spare ${(data.spare as Q).display})` : ""}</Text>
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
      const times = Math.min(Math.floor(total / Math.max(by, 1e-9)), 40);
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
      return null;
  }
}
