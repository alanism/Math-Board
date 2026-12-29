// Pictures for the homework topics: number lines, graphs, rectangles of factors, shapes,
// solids and dot plots. As in Picture.tsx, every number printed is the engine's own text, and
// whatever gives the answer away stays "?" until the user asks to check. The arithmetic here
// only decides where on the page a mark goes.
import type { ReactNode } from "react";
import type { Picture as PictureData } from "../engine/protocol";
import { BLUE, Frame, GREEN, INK, MARK, PAD, PAPER, SOFT, Text, W, num, said, val } from "./pictureKit";
import { QuestionPicture } from "./QuestionPicture";

const YELLOW = "var(--ll-sticky-yellow)";
const PINK = "var(--ll-sticky-pink)";

interface Mark { value: string; label: string; dot?: boolean; answer?: boolean; quiet?: boolean }
interface Point { x: string; y: string; label: string; answer?: boolean }
interface Curve { points: [string, string][]; label?: string }

export function MathPicture({ data, reveal, title }: { data: PictureData; reveal: boolean; title: string }) {
  const hidden = (text: string) => (reveal ? text : "?");
  switch (data.type) {
    case "number_line":
      return <NumberLine data={data} reveal={reveal} title={title} />;
    case "graph":
      return <Graph data={data} reveal={reveal} title={title} />;
    case "solid":
      return <Solid data={data} reveal={reveal} title={title} />;
    case "square_side": {
      const s = 110;
      const d = data.cube ? 34 : 0;
      return (
        <Frame h={s + d + 56} title={title}>
          {d > 0 && <path d={`M${PAD} ${20 + d} l${d} ${-d} h${s} l${-d} ${d} Z M${PAD + s} ${20 + d} l${d} ${-d} v${s} l${-d} ${d} Z`} fill={PAPER} stroke={INK} strokeWidth={1.4} />}
          <rect x={PAD} y={20 + d} width={s} height={s} fill={BLUE} stroke={INK} strokeWidth={1.6} />
          <Text x={PAD + s / 2} y={20 + d + s / 2 + 5} anchor="middle">{said(data.area)}</Text>
          <Text x={PAD + s + d + 14} y={20 + d + s / 2 + 5} fill={MARK}>each {data.cube ? "edge" : "side"}: {hidden(said(data.side))}</Text>
          <Text x={PAD} y={20 + d + s + 26} size={13} fill={SOFT}>{data.cube ? "a cube that holds this much" : "a square that covers this much"}</Text>
        </Frame>
      );
    }
    case "decimal_digits":
      return (
        <Frame h={84} title={title}>
          <Text x={PAD} y={36} size={20}>
            {String(data.fraction)} = {reveal ? (
              <>
                {String(data.whole)}{data.steady || data.repeats ? "." : ""}{String(data.steady)}
                <tspan fill={MARK} textDecoration="underline">{String(data.repeats).slice(0, 24)}</tspan>
                {data.repeats ? "…" : ""}
              </>
            ) : "?"}
          </Text>
          <Text x={PAD} y={66} size={14} fill={SOFT}>{!reveal ? "does the division ever come out even?" : data.ends ? "the division comes out even: it ends" : "the underlined part comes round again, forever"}</Text>
        </Frame>
      );
    case "rectangles": {
      // Every full rectangle that many squares can make. A prime makes only the single row.
      const pairs = (data.pairs as [string, string][]).map(([a, b]) => [Number(a), Number(b)] as const).slice(0, 6);
      const unit = Math.min(16, (W - PAD * 2 - 90) / Math.max(...pairs.map((p) => p[1])));
      let y = 14;
      const rows = pairs.map(([a, b]) => {
        const at = y;
        const h = Math.max(a * unit, 5);
        y += Math.max(h, 16) + 12;
        return { a, b, at, h };
      });
      return (
        <Frame h={y + 26} title={title}>
          {rows.map(({ a, b, at, h }, i) => (
            <g key={i}>
              <rect x={PAD} y={at} width={b * unit} height={h} fill={i % 2 ? GREEN : BLUE} stroke={INK} strokeWidth={1.3} />
              {unit >= 6 && Array.from({ length: b - 1 }, (_, j) => <line key={`v${j}`} x1={PAD + (j + 1) * unit} x2={PAD + (j + 1) * unit} y1={at} y2={at + h} stroke={INK} strokeWidth={0.5} />)}
              {unit >= 6 && Array.from({ length: a - 1 }, (_, j) => <line key={`h${j}`} x1={PAD} x2={PAD + b * unit} y1={at + (j + 1) * unit} y2={at + (j + 1) * unit} stroke={INK} strokeWidth={0.5} />)}
              <Text x={PAD + b * unit + 10} y={at + Math.max(h, 16) / 2 + 5} size={14}>{a} × {b}</Text>
            </g>
          ))}
          <Text x={PAD} y={y + 16} fill={MARK}>
            {!reveal ? `is ${String(data.number)} prime?` : data.prime ? "only a single row: prime" : `${(data.pairs as unknown[]).length > pairs.length ? "and more " : ""}more than one rectangle: not prime`}
          </Text>
        </Frame>
      );
    }
    case "area_model": {
      const rows = data.rows as string[];
      const cols = data.cols as string[];
      const cells = data.cells as string[][];
      const hideSides = data.hide === "sides" && !reveal;
      const hideCells = data.hide !== "sides" && !reveal;
      const cw = Math.min(130, (W - PAD * 2 - 70) / cols.length);
      const ch = 44;
      const fills = [BLUE, YELLOW, GREEN, PINK];
      return (
        <Frame h={34 + rows.length * ch + 34} title={title}>
          {cols.map((c, j) => <Text key={j} x={PAD + 60 + j * cw + cw / 2} y={22} anchor="middle">{hideSides ? "?" : c}</Text>)}
          {rows.map((r, i) => (
            <g key={i}>
              <Text x={PAD + 48} y={32 + i * ch + ch / 2 + 5} anchor="end">{hideSides ? "?" : r}</Text>
              {cells[i].map((c, j) => (
                <g key={j}>
                  <rect x={PAD + 60 + j * cw} y={30 + i * ch} width={cw} height={ch} fill={fills[(i + j) % fills.length]} stroke={INK} strokeWidth={1.4} />
                  <Text x={PAD + 60 + j * cw + cw / 2} y={30 + i * ch + ch / 2 + 5} anchor="middle">{hideCells ? "?" : c}</Text>
                </g>
              ))}
            </g>
          ))}
          <Text x={PAD + 60} y={34 + rows.length * ch + 24} fill={MARK}>all the pieces: {hideCells ? "?" : String(data.total)}</Text>
        </Frame>
      );
    }
    case "triangle": {
      const [b, h] = [val(data.base), val(data.height)];
      const s = Math.min(280 / b, 130 / h);
      const [w, t] = [b * s, h * s];
      const peak = PAD + w * 0.35;
      return (
        <Frame h={t + 84} title={title}>
          <rect x={PAD} y={16} width={w} height={t} fill={PAPER} stroke={SOFT} strokeWidth={1.4} strokeDasharray="5 4" />
          <path d={`M${PAD} ${16 + t} L${peak} 16 L${PAD + w} ${16 + t} Z`} fill={BLUE} stroke={INK} strokeWidth={1.6} />
          <line x1={peak} x2={peak} y1={16} y2={16 + t} stroke={INK} strokeDasharray="3 3" />
          <Text x={PAD + w / 2} y={16 + t + 20} anchor="middle">{said(data.base)}</Text>
          <Text x={PAD + w + 12} y={16 + t / 2 + 5}>{said(data.height)} high</Text>
          <Text x={PAD} y={16 + t + 50} fill={MARK}>half the dashed rectangle: {hidden(said(data.area))}</Text>
        </Frame>
      );
    }
    case "right_triangle": {
      const [b, h] = [val(data.base), val(data.height)];
      const s = Math.min(260 / b, 140 / h);
      const [w, t] = [b * s, h * s];
      const long = data.find === "long";
      if (data.find === "ratio") return <SideRatio data={data} reveal={reveal} title={title} w={w} t={t} />;
      return (
        <Frame h={t + 62} title={title}>
          <path d={`M${PAD + 60} 16 V${16 + t} H${PAD + 60 + w} Z`} fill={BLUE} stroke={INK} strokeWidth={1.8} />
          <path d={`M${PAD + 60} ${16 + t - 12} h12 v12`} fill="none" stroke={INK} strokeWidth={1.2} />
          <Text x={PAD + 52} y={16 + t / 2 + 5} anchor="end" fill={long ? INK : MARK}>{long ? said(data.height) : hidden(said(data.height))}</Text>
          <Text x={PAD + 60 + w / 2} y={16 + t + 20} anchor="middle">{said(data.base)}</Text>
          <Text x={PAD + 60 + w / 2 + 14} y={16 + t / 2 - 4} fill={long ? MARK : INK}>{long ? hidden(said(data.long)) : said(data.long)}</Text>
        </Frame>
      );
    }
    case "circle": {
      const r = 66;
      const [cx, cy] = [PAD + r + 4, r + 16];
      if (data.find === "radius" || data.find === "across") {
        const around = data.known === "around";
        const across = data.find === "across";
        return (
          <Frame h={r * 2 + 34} title={title}>
            <circle cx={cx} cy={cy} r={r} fill={around ? PAPER : BLUE} stroke={INK} strokeWidth={around ? 3.5 : 1.6} />
            <line x1={across ? cx - r : cx} y1={cy} x2={cx + r} y2={cy} stroke={MARK} strokeWidth={2.4} />
            <circle cx={cx} cy={cy} r={2.6} fill={INK} />
            <Text x={cx + r + 24} y={cy - 8}>{around ? "all the way round" : "inside"}: {said(data.given)}</Text>
            <Text x={cx + r + 24} y={cy + 18} fill={MARK}>{across ? "straight across" : "middle to edge"}: {hidden(said(data.result))}</Text>
          </Frame>
        );
      }
      const area = data.find === "area";
      return (
        <Frame h={r * 2 + 34} title={title}>
          <circle cx={cx} cy={cy} r={r} fill={area ? BLUE : PAPER} stroke={area ? INK : MARK} strokeWidth={area ? 1.6 : 3.5} />
          <line x1={cx} y1={cy} x2={cx + r} y2={cy} stroke={INK} strokeWidth={1.6} />
          <circle cx={cx} cy={cy} r={2.6} fill={INK} />
          <Text x={cx + r / 2} y={cy - 8} anchor="middle" size={14}>{said(data.radius)}</Text>
          <Text x={cx + r + 24} y={cy + 5} fill={MARK}>{area ? "inside" : "all the way round"}: {hidden(said(data.result))}</Text>
        </Frame>
      );
    }
    case "dots": {
      const values = (data.values as string[]).map(Number);
      const marks = data.marks as Mark[];
      const lo = Math.min(...values);
      const hi = Math.max(...values);
      const x = (v: number) => PAD + 14 + ((v - lo) / (hi - lo || 1)) * (W - PAD * 2 - 60);
      const stacked = new Map<number, number>();
      const placed = values.map((v) => {
        const k = stacked.get(v) ?? 0;
        stacked.set(v, k + 1);
        return [v, k] as const;
      });
      const tall = Math.max(...stacked.values());
      const step = Math.min(14, 120 / tall);
      const base = 20 + tall * step;
      const shown = marks.filter((m) => reveal || !m.answer);
      const picked = new Set((data.chosen as string[] | undefined)?.map(Number));
      return (
        <Frame h={base + 34 + shown.length * 18 + (data.told ? 26 : 0) + (data.ask ? 24 : 0)} title={title}>
          <line x1={PAD} x2={W - PAD} y1={base} y2={base} stroke={INK} strokeWidth={1.6} />
          {placed.map(([v, k], i) => <circle key={i} cx={x(v)} cy={base - 7 - k * step} r={Math.min(5.5, step / 2)} fill={reveal && picked.has(v) ? MARK : BLUE} stroke={INK} strokeWidth={1.1} />)}
          <Text x={x(lo)} y={base + 18} size={13} fill={SOFT} anchor="middle">{String(data.low)}</Text>
          {hi > lo && <Text x={x(hi)} y={base + 18} size={13} fill={SOFT} anchor="middle">{String(data.high)}</Text>}
          {!!data.told && <Text x={PAD} y={base + 46} size={14} fill={MARK}>{reveal ? "coloured" : "how many are"}: {String(data.told)}</Text>}
          {!!data.ask && <Text x={PAD} y={base + 48 + shown.length * 18} size={14} fill={MARK}>{reveal ? String(data.found) : String(data.ask)}</Text>}
          {shown.map((m, i) => (
            <g key={i}>
              <line x1={x(Number(m.value))} x2={x(Number(m.value))} y1={8} y2={base + 24 + i * 18} stroke={m.quiet ? SOFT : MARK} strokeWidth={1.8} strokeDasharray="4 3" />
              <Text x={x(Number(m.value)) + (x(Number(m.value)) > W * 0.7 ? -6 : 6)} y={base + 34 + i * 18} size={13} fill={m.quiet ? SOFT : MARK} anchor={x(Number(m.value)) > W * 0.7 ? "end" : "start"}>{m.label}</Text>
            </g>
          ))}
        </Frame>
      );
    }
    case "outcomes": {
      const sizes = (data.sizes as string[]).map(Number);
      const goal = data.sum ? Number(data.sum) : null;
      if (sizes.length === 2 && Math.max(...sizes) <= 12) {
        const c = 22;
        const [rows, cols] = sizes;
        return (
          <Frame h={36 + rows * c + 30} title={title}>
            {Array.from({ length: cols }, (_, j) => <Text key={j} x={PAD + 30 + j * c + c / 2} y={22} size={12} fill={SOFT} anchor="middle">{j + 1}</Text>)}
            {Array.from({ length: rows }, (_, i) => (
              <g key={i}>
                <Text x={PAD + 20} y={30 + i * c + c / 2 + 4} size={12} fill={SOFT} anchor="end">{i + 1}</Text>
                {Array.from({ length: cols }, (_, j) => (
                  <rect key={j} x={PAD + 30 + j * c} y={28 + i * c} width={c - 2} height={c - 2} rx={2} fill={reveal && goal !== null && i + j + 2 === goal ? MARK : goal === null ? BLUE : PAPER} stroke={INK} strokeWidth={1} />
                ))}
              </g>
            ))}
            <Text x={PAD} y={36 + rows * c + 20} size={14} fill={MARK}>{goal === null ? "one square for each way" : reveal ? `the coloured squares add to ${goal}` : `which squares add to ${goal}?`}</Text>
          </Frame>
        );
      }
      return (
        <Frame h={24 + sizes.length * 30 + 10} title={title}>
          {sizes.map((n, i) => (
            <g key={i}>
              {Array.from({ length: Math.min(n, 20) }, (_, j) => <circle key={j} cx={PAD + 10 + j * 22} cy={24 + i * 30} r={8} fill={[BLUE, YELLOW, GREEN, PINK][i % 4]} stroke={INK} strokeWidth={1.2} />)}
              <Text x={PAD + 14 + Math.min(n, 20) * 22} y={29 + i * 30} size={14}>{n > 20 ? `… ${n} choices` : `${n} to choose from`}</Text>
            </g>
          ))}
        </Frame>
      );
    }
    case "ratio_bar": {
      const [a, b] = [val(data.this), val(data.rest)];
      const span = W - PAD * 2 - 130;
      const cut = (a / (a + b)) * span;
      const whole = Number.isInteger(a) && Number.isInteger(b) && a + b <= 40;
      return (
        <Frame h={100} title={title}>
          <rect x={PAD} y={20} width={cut} height={26} fill={MARK} stroke={INK} strokeWidth={1.3} />
          <rect x={PAD + cut} y={20} width={span - cut} height={26} fill={BLUE} stroke={INK} strokeWidth={1.3} />
          {whole && Array.from({ length: a + b - 1 }, (_, i) => <line key={i} x1={PAD + ((i + 1) * span) / (a + b)} x2={PAD + ((i + 1) * span) / (a + b)} y1={20} y2={46} stroke={INK} strokeWidth={1} />)}
          <Text x={PAD + span + 10} y={38}>{said(data.total)}</Text>
          <Text x={PAD} y={64} size={13} fill={SOFT}>{said(data.this)} to {said(data.rest)}</Text>
          <Text x={PAD} y={90} fill={MARK}>{data.asks ? String(data.asks) : "this share"}: {hidden(said(data.mine))}</Text>
        </Frame>
      );
    }
    default:
      return <QuestionPicture data={data} reveal={reveal} title={title} />;
  }
}

function NumberLine({ data, reveal, title }: { data: PictureData; reveal: boolean; title: string }) {
  const all = data.marks as Mark[];
  const marks = all.filter((m) => reveal || !m.answer);
  const at = all.map((m) => num(m.value));
  const ray = data.ray as { from: string; up: boolean; closed: boolean } | undefined;
  let lo = Math.min(...at);
  let hi = Math.max(...at);
  const pad = (hi - lo || 2) * (ray ? 0.5 : 0.15);
  lo -= pad;
  hi += pad;
  const x = (v: number) => PAD + 12 + ((v - lo) / (hi - lo)) * (W - PAD * 2 - 24);
  const jump = data.jump ? marks.filter((m) => m.dot).map((m) => x(num(m.value))) : [];
  const y = jump.length ? 92 : 58;
  const ring = reveal && data.ring !== undefined ? num(data.ring) : null;
  // Labels that would print over each other step down a row.
  const below = marks.filter((m) => !m.dot).sort((a, b) => num(a.value) - num(b.value));
  let lastEnd = -Infinity;
  let row = 0;
  const rows = below.map((m) => {
    const half = m.label.length * 4;
    row = x(num(m.value)) - half < lastEnd + 6 ? (row + 1) % 2 : 0;
    lastEnd = x(num(m.value)) + half;
    return row;
  });
  return (
    <Frame h={y + 56} title={title}>
      <line x1={PAD} x2={W - PAD} y1={y} y2={y} stroke={INK} strokeWidth={1.8} />
      {ray && reveal && (
        <g>
          <line x1={x(num(ray.from))} x2={ray.up ? W - PAD - 6 : PAD + 6} y1={y} y2={y} stroke={MARK} strokeWidth={6} />
          <path d={ray.up ? `M${W - PAD + 4} ${y} l-14 -8 v16 Z` : `M${PAD - 4} ${y} l14 -8 v16 Z`} fill={MARK} />
          <circle cx={x(num(ray.from))} cy={y} r={7} fill={ray.closed ? MARK : PAPER} stroke={MARK} strokeWidth={3} />
        </g>
      )}
      {below.map((m, i) => (
        <g key={i}>
          {!(ray && num(m.value) === num(ray.from)) && <line x1={x(num(m.value))} x2={x(num(m.value))} y1={y - 8} y2={y + 8} stroke={INK} strokeWidth={1.6} />}
          {ring === num(m.value) && <circle cx={x(ring)} cy={y} r={13} fill="none" stroke={MARK} strokeWidth={3} />}
          <Text x={x(num(m.value))} y={y + 28 + rows[i] * 18} size={14} anchor="middle">{m.label}</Text>
        </g>
      ))}
      {marks.length < all.length && <Text x={W / 2} y={y - 24} size={14} fill={MARK} anchor="middle">what goes where?</Text>}
      {marks.filter((m) => m.dot).map((m, i) => (
        <g key={`d${i}`}>
          <circle cx={x(num(m.value))} cy={y} r={6} fill={BLUE} stroke={INK} strokeWidth={1.6} />
          <Text x={x(num(m.value))} y={y - 16} size={14} anchor="middle">{m.label}</Text>
        </g>
      ))}
      {jump.length === 2 && jump[0] !== jump[1] && (
        <g>
          <path d={`M${jump[0]} ${y - 34} Q${(jump[0] + jump[1]) / 2} ${y - 74} ${jump[1]} ${y - 34}`} fill="none" stroke={MARK} strokeWidth={2.4} />
          <Text x={(jump[0] + jump[1]) / 2} y={y - 62} anchor="middle" fill={MARK}>{reveal ? String(data.jump) : "?"}</Text>
        </g>
      )}
    </Frame>
  );
}

function Graph({ data, reveal, title }: { data: PictureData; reveal: boolean; title: string }) {
  const H = 230;
  const curves = (data.curves as Curve[]).map((c) => ({ ...c, points: c.points.map(([a, b]) => [Number(a), Number(b)] as const) }));
  const points = data.points as Point[];
  const spots = points.map((p) => [Number(p.x), Number(p.y)] as const);
  const lines = curves.length > 1; // two lines: look around where they meet, not at their far ends
  const xs = [0, ...spots.map((p) => p[0]), ...curves.flatMap((c) => c.points.map((p) => p[0]))];
  const middles = curves.map((c) => (c.points[0][1] + c.points[c.points.length - 1][1]) / 2).filter((v) => Math.abs(v) < 1e5);
  const ys = lines
    ? [0, ...(spots.length ? spots.map((p) => p[1]) : middles)].flatMap((v) => [v - 4, v + 4])
    : [0, ...spots.map((p) => p[1]), ...curves.flatMap((c) => c.points.map((p) => p[1]))];
  let [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const [px, py] = [(x1 - x0 || 2) * 0.12, (y1 - y0 || 2) * 0.14];
  [x0, x1, y0, y1] = [x0 - px, x1 + px, y0 - py, y1 + py];
  if (data.path || data.equal) {
    // Moves on a grid: keep squares square, so a quarter turn looks like one.
    const unit = Math.max((x1 - x0) / (W - PAD * 2), (y1 - y0) / H);
    const [gx, gy] = [unit * (W - PAD * 2) - (x1 - x0), unit * H - (y1 - y0)];
    [x0, x1, y0, y1] = [x0 - gx / 2, x1 + gx / 2, y0 - gy / 2, y1 + gy / 2];
  }
  const x = (v: number) => PAD + ((v - x0) / (x1 - x0)) * (W - PAD * 2);
  const y = (v: number) => 10 + ((y1 - v) / (y1 - y0)) * H;
  const colors = [MARK, "var(--ll-ink)"];
  const clip = `graph-${title.replace(/\W/g, "")}`;
  const seen = points.filter((p) => reveal || !p.answer || !data.path);
  const at = (ps: Point[]) => ps.map((p) => `${x(Number(p.x))},${y(Number(p.y))}`).join(" ");
  const grid: ReactNode[] = [];
  if (data.path && x1 - x0 < 60) {
    for (let i = Math.ceil(x0); i <= x1; i++) grid.push(<line key={`x${i}`} x1={x(i)} x2={x(i)} y1={10} y2={10 + H} />);
    for (let i = Math.ceil(y0); i <= y1; i++) grid.push(<line key={`y${i}`} x1={PAD} x2={W - PAD} y1={y(i)} y2={y(i)} />);
  }
  return (
    <Frame h={H + 20 + (lines ? 26 : 0)} title={title}>
      <clipPath id={clip}><rect x={PAD} y={10} width={W - PAD * 2} height={H} /></clipPath>
      <rect x={PAD} y={10} width={W - PAD * 2} height={H} fill="var(--ll-check)" stroke={SOFT} strokeWidth={1} />
      <g stroke="var(--ll-check-rule)" strokeWidth={0.8}>{grid}</g>
      <line x1={PAD} x2={W - PAD} y1={y(0)} y2={y(0)} stroke={INK} strokeWidth={1.4} />
      <line x1={x(0)} x2={x(0)} y1={10} y2={10 + H} stroke={INK} strokeWidth={1.4} />
      <Text x={W - PAD - 6} y={y(0) - 6} size={13} fill={SOFT} anchor="end">x</Text>
      <Text x={x(0) + 6} y={24} size={13} fill={SOFT}>y</Text>
      <g clipPath={`url(#${clip})`}>
        {curves.map((c, i) => (
          <polyline key={i} points={c.points.map(([a, b]) => `${x(a)},${y(Math.max(Math.min(b, y1 + (y1 - y0) * 50), y0 - (y1 - y0) * 50))}`).join(" ")} fill="none" stroke={colors[i % 2]} strokeWidth={2.4} strokeDasharray={i ? "8 4" : undefined} />
        ))}
        {!!data.steps && spots.length === 2 && <path d={`M${x(spots[0][0])} ${y(spots[0][1])} H${x(spots[1][0])} V${y(spots[1][1])}`} fill="none" stroke={INK} strokeWidth={1.6} strokeDasharray="4 3" />}
        {!!data.closed && reveal && <polygon points={at(seen)} fill={BLUE} fillOpacity={0.5} stroke={INK} strokeWidth={1.8} />}
        {!!data.path && !(data.closed && reveal) && seen.length > 1 && <polyline points={at(seen)} fill="none" stroke={MARK} strokeWidth={1.8} strokeDasharray="5 4" />}
      </g>
      {!!data.quarters && [["1", 1, 1], ["2", -1, 1], ["3", -1, -1], ["4", 1, -1]].map(([name, h, v]) => (
        <Text key={name} x={h === 1 ? W - PAD - 26 : PAD + 26} y={v === 1 ? 48 : H - 8} size={20} fill={SOFT} anchor="middle">{reveal ? name : "?"}</Text>
      ))}
      {seen.map((p, i) => {
        const right = x(Number(p.x)) > W * 0.72;
        return (
          <g key={i}>
            <circle cx={x(Number(p.x))} cy={y(Number(p.y))} r={5.5} fill={p.answer ? MARK : BLUE} stroke={INK} strokeWidth={1.5} />
            <Text x={x(Number(p.x)) + (right ? -10 : 10)} y={Math.max(y(Number(p.y)) - 9, 24)} size={14} anchor={right ? "end" : "start"} halo="var(--ll-check)">{p.answer && !reveal ? "?" : p.label}</Text>
          </g>
        );
      })}
      {lines && curves.map((c, i) => c.label && (
        <g key={`l${i}`}>
          <line x1={PAD + i * 270} x2={PAD + 26 + i * 270} y1={H + 29} y2={H + 29} stroke={colors[i % 2]} strokeWidth={2.4} strokeDasharray={i ? "8 4" : undefined} />
          <Text x={PAD + 34 + i * 270} y={H + 34} size={14}>{c.label}</Text>
        </g>
      ))}
    </Frame>
  );
}

function Solid({ data, reveal, title }: { data: PictureData; reveal: boolean; title: string }) {
  const tall = data.find === "height"; // the volume is given and the height is what's asked
  const answer = tall ? <>holds {said(data.result)}</> : <>{data.find === "surface" ? "all six faces" : "holds"}: {reveal ? said(data.result) : "?"}</>;
  const pen = { stroke: INK, strokeWidth: 1.6 };
  if (data.shape === "box") {
    const [l, w, h] = [val(data.length), val(data.width), val(data.height)];
    const s = Math.min(210 / l, 110 / h, 150 / w);
    const [L, H, D] = [Math.max(l * s, 14), Math.max(h * s, 14), Math.max(w * s * 0.5, 10)];
    const top = 20 + D;
    return (
      <Frame h={top + H + 58} title={title}>
        <rect x={PAD} y={top} width={L} height={H} fill={BLUE} {...pen} />
        <path d={`M${PAD} ${top} l${D} ${-D} h${L} l${-D} ${D} Z`} fill={YELLOW} {...pen} />
        <path d={`M${PAD + L} ${top} l${D} ${-D} v${H} l${-D} ${D} Z`} fill={GREEN} {...pen} />
        <Text x={PAD + L / 2} y={top + H + 20} anchor="middle" size={14}>{said(data.length)}</Text>
        <Text x={PAD + L + D + 10} y={top - D + H / 2 + 5} size={14}>{said(data.height)} high</Text>
        <Text x={PAD + L + D / 2 + 10} y={top + H - D / 2 + 14} size={14}>{said(data.width)}</Text>
        <Text x={PAD} y={top + H + 46} fill={MARK}>{answer}</Text>
      </Frame>
    );
  }
  const [cx, rx, ry, top, bottom] = [PAD + 80, 70, 18, 34, 150];
  const labels = (
    <>
      {data.height !== undefined && <Text x={cx + rx + 18} y={96} size={tall ? 15 : 14} fill={tall ? MARK : INK}>{tall && !reveal ? "how high?" : `${said(data.height)} high`}</Text>}
      <Text x={cx + rx + 18} y={bottom + 5} size={14}>{data.base !== undefined ? `base ${said(data.base)}` : `${said(data.radius)} from the middle to the edge`}</Text>
      <Text x={PAD} y={200} fill={tall ? INK : MARK}>{answer}</Text>
    </>
  );
  const base = `M${cx - rx} ${bottom} l34 18 h${rx * 2 - 34} l-34 -18 Z`;
  return (
    <Frame h={212} title={title}>
      {data.shape === "sphere" && (
        <g>
          <rect x={cx - 62} y={30} width={124} height={124} fill="none" stroke={SOFT} strokeDasharray="5 4" />
          <circle cx={cx} cy={92} r={62} fill={BLUE} {...pen} />
          <ellipse cx={cx} cy={92} rx={62} ry={16} fill="none" stroke={INK} strokeDasharray="4 3" />
          <line x1={cx} x2={cx + 62} y1={92} y2={92} {...pen} />
        </g>
      )}
      {data.shape === "cylinder" && (
        <g>
          <path d={`M${cx - rx} ${top} V${bottom} A${rx} ${ry} 0 0 0 ${cx + rx} ${bottom} V${top}`} fill={BLUE} {...pen} />
          <ellipse cx={cx} cy={top} rx={rx} ry={ry} fill={YELLOW} {...pen} />
          <line x1={cx} x2={cx + rx} y1={top} y2={top} {...pen} />
        </g>
      )}
      {data.shape === "cone" && (
        <g>
          <path d={`M${cx - rx} ${bottom} L${cx} 24 L${cx + rx} ${bottom} A${rx} ${ry} 0 0 1 ${cx - rx} ${bottom}`} fill={BLUE} {...pen} />
          <path d={`M${cx - rx} ${bottom} A${rx} ${ry} 0 0 1 ${cx + rx} ${bottom}`} fill="none" stroke={INK} strokeDasharray="4 3" />
          <line x1={cx} x2={cx} y1={24} y2={bottom} stroke={INK} strokeDasharray="4 3" />
        </g>
      )}
      {data.shape === "pyramid" && (
        <g>
          <path d={base} fill={YELLOW} {...pen} />
          <path d={`M${cx - rx} ${bottom} L${cx} 24 L${cx - rx + 34} ${bottom + 18} Z M${cx - rx + 34} ${bottom + 18} L${cx} 24 L${cx + rx} ${bottom + 18} Z`} fill={BLUE} {...pen} />
        </g>
      )}
      {data.shape === "prism" && (
        <g>
          <path d={`M${cx - rx} ${top} V${bottom} l34 18 V${top + 18} Z M${cx - rx + 34} ${top + 18} V${bottom + 18} H${cx + rx} V${top + 18} Z`} fill={BLUE} {...pen} />
          <path d={`M${cx - rx} ${top} l34 18 h${rx * 2 - 34} l-34 -18 Z`} fill={YELLOW} {...pen} />
        </g>
      )}
      {labels}
    </Frame>
  );
}

/** A right triangle with every side known: the two sides a ratio compares are drawn heavy. */
function SideRatio({ data, reveal, title, w, t }: { data: PictureData; reveal: boolean; title: string; w: number; t: number }) {
  const [left, right, top, foot] = [PAD + 60, PAD + 60 + w, 16, 16 + t];
  const used = data.use as string[];
  const side = (name: string, x1: number, y1: number, x2: number, y2: number) => <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={used.includes(name) ? MARK : INK} strokeWidth={used.includes(name) ? 4 : 1.6} strokeLinecap="round" />;
  const turn = Math.atan2(t, w);
  const r = Math.min(34, w * 0.4);
  return (
    <Frame h={t + 90} title={title}>
      <path d={`M${left} ${top} V${foot} H${right} Z`} fill={BLUE} fillOpacity={0.5} />
      <path d={`M${left} ${foot - 12} h12 v12`} fill="none" stroke={INK} strokeWidth={1.2} />
      {side("opposite", left, top, left, foot)}
      {side("adjacent", left, foot, right, foot)}
      {side("hypotenuse", left, top, right, foot)}
      <path d={`M${right - r} ${foot} A${r} ${r} 0 0 1 ${right - r * Math.cos(turn)} ${foot - r * Math.sin(turn)}`} fill="none" stroke={INK} strokeWidth={2} />
      <Text x={right + 10} y={foot + 4}>θ</Text>
      <Text x={left - 8} y={(top + foot) / 2 + 5} anchor="end">{said(data.height)}</Text>
      <Text x={left + w / 2} y={foot + 20} anchor="middle">{said(data.base)}</Text>
      <Text x={left + w / 2 + 14} y={(top + foot) / 2 - 4}>{said(data.long)}</Text>
      <Text x={PAD} y={foot + 56} fill={MARK}>{String(data.ratio)}, one heavy side over the other: {reveal ? String(data.result) : "?"}</Text>
    </Frame>
  );
}
