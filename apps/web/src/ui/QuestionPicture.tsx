// Pictures for the kinds of question that turn up on tests rather than in everyday problems:
// reading a scale, a clock or a table, regrouping, patterns, angles that go together, checking
// someone's working. As in Picture.tsx, every number printed is the engine's own text, and the
// answer stays "?" until the user asks to check. That includes anything that gives it away by
// being counted, such as how many tiles are missing.
import type { ReactNode } from "react";
import type { Picture as PictureData } from "../engine/protocol";
import { BLUE, Bar, Frame, GREEN, INK, MARK, PAD, PAPER, SOFT, Text, W, num, said, val } from "./pictureKit";

const YELLOW = "var(--ll-sticky-yellow)";
const PINK = "var(--ll-sticky-pink)";
const SPAN = W - PAD * 2;
const pen = { stroke: INK, strokeWidth: 1.5 };
const list = (n: number) => Array.from({ length: n }, (_, i) => i);

/** Where a turn of `deg` (counted up from the right) lands, `len` away from the middle. */
const turned = (cx: number, cy: number, deg: number, len: number): [number, number] => [cx + len * Math.cos((deg * Math.PI) / 180), cy - len * Math.sin((deg * Math.PI) / 180)];

/** Words broken at spaces, so nothing runs off the paper. */
function wrap(text: string, max: number): string[] {
  const out: string[] = [];
  for (const word of text.split(" ")) {
    if (out.length && `${out[out.length - 1]} ${word}`.length <= max) out[out.length - 1] += ` ${word}`;
    else out.push(word);
  }
  return out;
}

export function QuestionPicture({ data, reveal, title }: { data: PictureData; reveal: boolean; title: string }) {
  const hidden = (v: unknown) => (reveal ? String(v).replace(/^-/, "−") : "?");
  switch (data.type) {
    case "fill_groups": {
      // Full groups side by side, then the one that isn't full. How many there are is a secret.
      const [each, total] = [val(data.each), val(data.total)];
      const shown = Math.min(Math.ceil(total / each), 8);
      const more = Math.ceil(total / each) > shown;
      const last = val(data.left);
      const cw = Math.min(90, (SPAN - 40) / (reveal ? shown : 3));
      return (
        <Frame h={118} title={title}>
          {reveal ? (
            list(shown).map((i) => {
              const part = i === shown - 1 && last > 0 ? last / each : 1;
              const x = PAD + i * cw + (more && i === shown - 1 ? 24 : 0);
              return (
                <g key={i}>
                  <rect x={x} y={20} width={(cw - 8) * part} height={40} fill={part < 1 ? MARK : BLUE} />
                  <rect x={x} y={20} width={cw - 8} height={40} fill="none" {...pen} strokeDasharray={part < 1 ? "4 3" : undefined} />
                </g>
              );
            })
          ) : (
            <g>
              {[0, 1].map((i) => <rect key={i} x={PAD + i * cw} y={20} width={cw - 8} height={40} fill={BLUE} {...pen} />)}
              <Text x={PAD + 2 * cw + 8} y={46} size={18}>…</Text>
            </g>
          )}
          {more && reveal && <Text x={PAD + (shown - 1) * cw + 2} y={46}>…</Text>}
          <Text x={PAD} y={82} size={14}>{said(data.total)}, {said(data.each)} in each</Text>
          <Text x={PAD} y={106} fill={MARK}>{reveal ? `${String(data.full)} full${last > 0 ? `, and ${said(data.left)} left over` : ", none left over"}` : "how many full, and what's left over?"}</Text>
        </Frame>
      );
    }
    case "share_back": {
      const pct = num(data.percent);
      const s = (SPAN - 150) / Math.max(pct, 100);
      return (
        <Frame h={126} title={title}>
          <Bar x={PAD} y={16} w={100 * s} fill={YELLOW} label={reveal ? said(data.whole) : "?"} />
          <Text x={PAD + 8} y={32} size={13}>{data.now ? "before" : "the whole"}: 100%</Text>
          <Bar x={PAD} y={60} w={pct * s} label={said(data.part)} />
          <Text x={PAD} y={104} size={14} fill={SOFT}>{data.now ? String(data.now) : "the part we know"}: {String(data.percent)}% of the whole</Text>
        </Frame>
      );
    }
    case "tiles": {
      const [plus, minus] = [Number(data.plus), Number(data.minus)];
      const most = Math.max(plus, minus);
      if (most > 40)
        return (
          <Frame h={104} title={title}>
            <Bar x={PAD} y={14} w={(plus / most) * (SPAN - 90)} fill={YELLOW} label={`${plus} of +`} />
            <Bar x={PAD} y={42} w={(minus / most) * (SPAN - 90)} fill={PINK} label={`${minus} of −`} />
            <Text x={PAD} y={94} fill={MARK}>needed to reach 0: {hidden(data.need)}</Text>
          </Frame>
        );
      const c = Math.min(30, SPAN / Math.max(most, 1));
      const row = (n: number, sign: string, y: number, fill: string) => list(n).map((i) => (
        <g key={`${sign}${i}`}>
          <rect x={PAD + i * c} y={y} width={c - 3} height={c - 3} rx={2} fill={fill} {...pen} />
          <Text x={PAD + i * c + (c - 3) / 2} y={y + c / 2 + 3} size={c * 0.6} anchor="middle">{sign}</Text>
        </g>
      ));
      const short = plus < minus ? 10 : 10 + c;
      return (
        <Frame h={c * 2 + 50} title={title}>
          {row(plus, "+", 10, YELLOW)}
          {row(minus, "−", 10 + c, PINK)}
          {reveal && list(most - Math.min(plus, minus)).map((i) => <rect key={i} x={PAD + (Math.min(plus, minus) + i) * c} y={short} width={c - 3} height={c - 3} rx={2} fill="none" stroke={MARK} strokeWidth={1.8} strokeDasharray="4 3" />)}
          <Text x={PAD} y={c * 2 + 38} fill={MARK}>needed so every tile has a partner: {hidden(data.need)}</Text>
        </Frame>
      );
    }
    case "copies": {
      // A power written out as the factors it stands for.
      const [a, b] = [Number(data.first), Number(data.second)];
      const c = 26;
      const factors = (n: number, x: number, y: number, fill: string, gone = 0) => list(n).map((i) => (
        <g key={`${x}-${y}-${i}`}>
          <rect x={x + i * c} y={y} width={c - 4} height={c - 4} rx={3} fill={fill} {...pen} />
          <Text x={x + i * c + (c - 4) / 2} y={y + 16} size={14} anchor="middle">b</Text>
          {i < gone && <line x1={x + i * c - 1} y1={y + c - 3} x2={x + i * c + c - 3} y2={y - 1} stroke={MARK} strokeWidth={2} />}
        </g>
      ));
      const rule = String(data.rule);
      const foot = <>b{rule === "multiply" ? "'s in all" : rule === "divide" ? "'s left" : "'s in all"}: {hidden(data.result)}</>;
      const words = rule === "power" ? `(b to the ${data.first}) to the ${data.second}` : `b to the ${data.first} ${rule === "divide" ? "÷" : "×"} b to the ${data.second}`;
      const fits = !!data.small && (rule === "multiply" ? (a + b) * c < SPAN - 20 : rule === "divide" ? Math.max(a, b) * c < SPAN : a * c < SPAN - 40 && b <= 6);
      if (!fits)
        return (
          <Frame h={84} title={title}>
            <Text x={PAD} y={30} size={17}>{words}</Text>
            <Text x={PAD} y={64} fill={MARK}>b to the {hidden(data.result)}</Text>
          </Frame>
        );
      const rows = rule === "power" ? b : rule === "divide" ? 2 : 1;
      return (
        <Frame h={rows * c + 72} title={title}>
          {rule === "multiply" && <>{factors(a, PAD, 12, BLUE)}{factors(b, PAD + a * c + 12, 12, YELLOW)}</>}
          {rule === "divide" && (
            <>
              {factors(a, PAD, 10, BLUE, reveal ? Math.min(a, b) : 0)}
              <line x1={PAD} x2={PAD + Math.max(a, b) * c} y1={10 + c - 1} y2={10 + c - 1} stroke={INK} strokeWidth={1.6} />
              {factors(b, PAD, 12 + c, YELLOW, reveal ? Math.min(a, b) : 0)}
            </>
          )}
          {rule === "power" && list(b).flatMap((i) => factors(a, PAD, 12 + i * c, i % 2 ? YELLOW : BLUE))}
          <Text x={PAD} y={rows * c + 32} size={14} fill={SOFT}>{words}</Text>
          <Text x={PAD} y={rows * c + 58} fill={MARK}>{foot}</Text>
        </Frame>
      );
    }
    case "place_blocks": {
      const places = data.places as { name: string; count: number; after: number }[];
      const cw = Math.min(150, SPAN / places.length);
      const c = 11;
      const rows = Math.max(1, ...places.map((p) => Math.ceil(Math.min(p.count, 40) / 10)));
      const top = 34;
      return (
        <Frame h={top + rows * c + 78} title={title}>
          {places.map((p, i) => {
            const x = PAD + i * cw;
            return (
              <g key={p.name}>
                <rect x={x} y={6} width={cw} height={top + rows * c + 34} fill={PAPER} {...pen} />
                <Text x={x + cw / 2} y={24} size={cw < 90 ? 11 : 14} fill={SOFT} anchor="middle">{p.name}</Text>
                {cw >= 116 ? (
                  list(Math.min(p.count, 40)).map((k) => <circle key={k} cx={x + (cw - 10 * c) / 2 + (k % 10) * c + c / 2} cy={top + Math.floor(k / 10) * c + c / 2} r={4.4} fill={[BLUE, YELLOW, GREEN, PINK][i % 4]} stroke={INK} strokeWidth={0.9} />)
                ) : (
                  <Text x={x + cw / 2} y={top + rows * c} size={17} anchor="middle">{p.count}</Text>
                )}
                {cw >= 116 && <Text x={x + cw / 2} y={top + rows * c + 26} anchor="middle">{p.count}{reveal && p.after !== p.count ? `, now ${p.after}` : ""}</Text>}
                {cw < 116 && reveal && p.after !== p.count && <Text x={x + cw / 2} y={top + rows * c + 26} size={13} fill={MARK} anchor="middle">now {p.after}</Text>}
              </g>
            );
          })}
          <Text x={PAD} y={top + rows * c + 66} fill={MARK}>
            {reveal ? `altogether ${String(data.total)}` : places.some((p) => p.count > 9) ? "ten of one kind trade for one of the next kind up" : "altogether ?"}
          </Text>
        </Frame>
      );
    }
    case "resize": {
      const [a, b] = [val(data.before), val(data.after)];
      const secret = data.find === "after";
      const s = 230 / Math.max(a, b);
      // The new size would give itself away, so it is only sketched until the answer is shown.
      const box = (len: number, x: number, fill: string, label: string, dashed = false) => (
        <g>
          <path d={`M${x} 130 h${len} l${-len * 0.35} ${-len * 0.42} Z`} fill={fill} {...pen} strokeDasharray={dashed ? "5 4" : undefined} />
          <Text x={x + len / 2} y={150} anchor="middle" fill={dashed ? MARK : INK}>{label}</Text>
        </g>
      );
      return (
        <Frame h={190} title={title}>
          {box(secret && !reveal ? 100 : Math.max(a * s, 6), PAD, BLUE, said(data.before))}
          {secret && !reveal ? box(140, W / 2 + 10, PAPER, "?", true) : box(Math.max(b * s, 6), W / 2 + 10, GREEN, said(data.after))}
          <Text x={PAD} y={180} fill={MARK}>every length × {secret ? String(data.factor) : hidden(data.factor)}</Text>
          {secret && !reveal && <Text x={W - PAD} y={180} size={13} fill={SOFT} anchor="end">not drawn to scale</Text>}
        </Frame>
      );
    }
    case "checks": {
      const rows = (data.rows as { text: string; good: boolean | null }[]).map((r) => ({ ...r, lines: wrap(r.text, 52) }));
      const rules = wrap(((data.rules as string[] | undefined) ?? []).join(",   "), 60);
      let y = rules[0] ? 20 + rules.length * 20 : 12;
      const wrong = Number(data.wrong ?? 0);
      return (
        <Frame h={y + rows.reduce((h, r) => h + r.lines.length * 20 + 12, 0) + 8} title={title}>
          {rules[0] && rules.map((t, i) => <Text key={i} x={PAD} y={22 + i * 20} fill={SOFT}>{t}</Text>)}
          {rows.map((r, i) => {
            const at = y;
            const h = r.lines.length * 20 + 6;
            y += h + 6;
            const known = reveal && r.good !== null;
            return (
              <g key={i}>
                <rect x={PAD} y={at} width={SPAN} height={h} rx={3} fill={known ? (r.good ? GREEN : PINK) : PAPER} fillOpacity={0.6} stroke={reveal && wrong === i + 1 ? MARK : INK} strokeWidth={reveal && wrong === i + 1 ? 3 : 1.2} />
                {r.lines.map((t, k) => <Text key={k} x={PAD + 34} y={at + 18 + k * 20}>{t}</Text>)}
                <Text x={PAD + 16} y={at + 18} anchor="middle">{known ? (r.good ? "✓" : "✗") : reveal ? "·" : "?"}</Text>
              </g>
            );
          })}
        </Frame>
      );
    }
    case "scale":
      return <Scale data={data} reveal={reveal} title={title} />;
    case "clocks": {
      const at = (t: unknown) => t as { hour: number; minute: number; label: string };
      const [from, to] = [at(data.from), at(data.to)];
      return (
        <Frame h={196} title={title}>
          <Clock cx={PAD + 74} cy={82} r={70} minutes={from.hour * 60 + from.minute} />
          <Clock cx={W - PAD - 74} cy={82} r={70} minutes={to.hour * 60 + to.minute} />
          <Text x={PAD + 74} y={182} anchor="middle">{from.label}</Text>
          <Text x={W - PAD - 74} y={182} anchor="middle">{to.label}</Text>
          <path d={`M${PAD + 160} 82 H${W - PAD - 164} m-12 -7 l12 7 l-12 7`} fill="none" stroke={MARK} strokeWidth={2.2} />
          <Text x={W / 2} y={68} anchor="middle" fill={MARK}>{hidden(data.gap)}</Text>
        </Frame>
      );
    }
    case "box_plot": {
      const marks = data.marks as { value: string; label: string }[];
      const find = String(data.find);
      const at = marks.map((m) => num(m.value));
      const wide = at[4] - at[0] || 1;
      const xs = at.map((v) => PAD + 24 + ((v - at[0]) / wide) * (SPAN - 48));
      const one = ["low", "q1", "median", "q3", "high"].indexOf(find);
      const [from, to] = find === "iqr" ? [xs[1], xs[3]] : find === "range" ? [xs[0], xs[4]] : [0, 0];
      let end = -Infinity;
      let row = 0;
      return (
        <Frame h={158} title={title}>
          <line x1={xs[0]} x2={xs[1]} y1={44} y2={44} {...pen} />
          <line x1={xs[3]} x2={xs[4]} y1={44} y2={44} {...pen} />
          <rect x={xs[1]} y={22} width={Math.max(xs[3] - xs[1], 1)} height={44} fill={BLUE} {...pen} />
          {xs.map((x, i) => {
            const label = i === one ? hidden(marks[i].label) : marks[i].label;
            row = x - label.length * 4 < end + 6 ? (row + 1) % 2 : 0;
            end = x + label.length * 4;
            return (
              <g key={i}>
                <line x1={x} x2={x} y1={i % 4 ? 22 : 34} y2={i % 4 ? 66 : 54} stroke={i === one ? MARK : INK} strokeWidth={i === one || i === 2 ? 3 : 1.6} />
                <Text x={x} y={86 + row * 18} size={14} anchor="middle" fill={i === one ? MARK : INK}>{label}</Text>
              </g>
            );
          })}
          {to > from && <path d={`M${from} 112 v8 H${to} v-8`} fill="none" stroke={MARK} strokeWidth={2.2} />}
          <Text x={to > from ? (from + to) / 2 : PAD + 24} y={144} fill={MARK} anchor={to > from ? "middle" : "start"}>
            {{ iqr: "length of the box", range: "end to end", low: "the least", q1: "where the box starts", median: "the line in the box", q3: "where the box ends", high: "the greatest" }[find] ?? ""}: {hidden(data.result)}
          </Text>
        </Frame>
      );
    }
    case "two_way": {
      const rows = data.rows as string[][];
      const [r, c] = [Number(data.row), Number(data.column)];
      const cols = rows[0].length;
      const cw = Math.min(110, SPAN / (cols + 1));
      const picked = (i: number, j: number) => (!r || r === i + 1) && (!c || c === j + 1);
      // The total sits at the end of the row or column it adds up.
      const [tx, ty] = [c && !r ? c - 1 : cols, r ? r - 1 : c ? rows.length : rows.length - 1];
      const oneCell = !!r && !!c;
      return (
        <Frame h={(rows.length + 1) * 36 + 24} title={title}>
          {rows.map((row, i) => row.map((t, j) => (
            <g key={`${i}-${j}`}>
              <rect x={PAD + j * cw} y={10 + i * 36} width={cw} height={36} fill={picked(i, j) ? YELLOW : PAPER} {...pen} />
              <Text x={PAD + j * cw + cw / 2} y={33 + i * 36} anchor="middle">{oneCell && picked(i, j) ? hidden(t) : t}</Text>
            </g>
          )))}
          {!oneCell && <Text x={PAD + tx * cw + (tx === cols ? 14 : cw / 2)} y={33 + ty * 36} anchor={tx === cols ? "start" : "middle"} fill={MARK}>= {hidden(data.result)}</Text>}
        </Frame>
      );
    }
    case "sequence": {
      const terms = data.terms as string[];
      const cw = Math.min(96, SPAN / (terms.length + 1));
      const find = String(data.find);
      const step = hidden(data.step);
      const ask = find === "term" ? `number ${data.at} in the list` : find === "place" ? `where ${data.at} comes` : find === "all" ? "all the steps together" : "the step";
      return (
        <Frame h={130} title={title}>
          {terms.map((t, i) => (
            <g key={i}>
              <circle cx={PAD + i * cw + 24} cy={64} r={22} fill={BLUE} {...pen} />
              <Text x={PAD + i * cw + 24} y={69} size={t.length > 5 ? 11 : 15} anchor="middle">{t}</Text>
              {i < terms.length - 1 && (
                <g>
                  <path d={`M${PAD + i * cw + 34} 40 q${cw / 2 - 10} -22 ${cw - 20} 0`} fill="none" stroke={MARK} strokeWidth={1.8} />
                  <Text x={PAD + i * cw + 24 + cw / 2} y={20} size={13} fill={MARK} anchor="middle">{step}</Text>
                </g>
              )}
            </g>
          ))}
          {find !== "all" && <Text x={PAD + terms.length * cw + 6} y={69} size={18}>…</Text>}
          <Text x={PAD} y={116} fill={MARK}>{ask}: {hidden(data.result)}</Text>
        </Frame>
      );
    }
    case "growth": {
      // Three times through, so the curve shows. Its bars don't show the number asked for.
      const m = num(data.multiplier);
      const given = data.find === "multiplier" ? `${String(data.change)} each time` : `× ${String(data.multiplier)} each time`;
      const answer = data.find === "multiplier" ? `× ${hidden(data.multiplier)} each time` : `${hidden(data.change)} each time`;
      const heights = list(4).map((i) => m ** i);
      const s = 96 / Math.max(...heights);
      return (
        <Frame h={174} title={title}>
          {heights.map((h, i) => <rect key={i} x={PAD + i * 62} y={110 - h * s} width={46} height={Math.max(h * s, 1)} fill={i ? BLUE : YELLOW} {...pen} />)}
          <line x1={PAD} x2={PAD + 240} y1={110} y2={110} {...pen} />
          <Text x={PAD + 23} y={128} size={13} fill={SOFT} anchor="middle">start</Text>
          <Text x={PAD + 147} y={128} size={13} fill={SOFT} anchor="middle">then, time after time</Text>
          <Text x={PAD + 268} y={52}>{given}</Text>
          {reveal && <Text x={PAD + 268} y={78} size={14} fill={SOFT}>{String(data.percent)}% of what it was</Text>}
          <Text x={PAD} y={160} fill={MARK}>the same as {answer}</Text>
        </Frame>
      );
    }
    case "stack": {
      const rows = data.rows as { text: string; note: string }[];
      return (
        <Frame h={rows.length * 30 + 62} title={title}>
          {rows.map((r, i) => (
            <g key={i}>
              <Text x={PAD + 24} y={28 + i * 30} size={17}>{r.text}</Text>
              <Text x={W - PAD} y={28 + i * 30} size={13} fill={SOFT} anchor="end">{r.note}</Text>
            </g>
          ))}
          <Text x={PAD} y={28 + (rows.length - 1) * 30} size={18}>+</Text>
          <line x1={PAD} x2={W - PAD - 130} y1={rows.length * 30 + 12} y2={rows.length * 30 + 12} stroke={INK} strokeWidth={1.8} />
          <Text x={PAD + 24} y={rows.length * 30 + 38} size={17} fill={MARK}>{hidden(data.total)}</Text>
        </Frame>
      );
    }
    case "around": {
      const [l, w] = [val(data.length), val(data.width)];
      const missing = data.find === "width";
      const s = Math.min(260 / l, 120 / w);
      const [bw, bh] = missing && !reveal ? [220, 90] : [Math.max(l * s, 12), Math.max(w * s, 12)];
      return (
        <Frame h={bh + 88} title={title}>
          <rect x={PAD + 4} y={16} width={bw} height={bh} fill={PAPER} stroke={missing ? INK : MARK} strokeWidth={3.5} strokeDasharray={missing && !reveal ? "7 5" : undefined} />
          <Text x={PAD + 4 + bw / 2} y={16 + bh + 22} anchor="middle">{said(data.length)}</Text>
          <Text x={PAD + bw + 18} y={16 + bh / 2 + 5} fill={missing ? MARK : INK}>{missing ? hidden(said(data.width)) : said(data.width)}</Text>
          <Text x={PAD} y={bh + 72} fill={missing ? INK : MARK}>all the way round: {missing ? said(data.around) : hidden(said(data.around))}</Text>
          {missing && !reveal && <Text x={W - PAD} y={bh + 72} size={13} fill={SOFT} anchor="end">not drawn to scale</Text>}
        </Frame>
      );
    }
    case "net":
      return (
        <Frame h={210} title={title}>
          <rect x={PAD} y={66} width={280} height={62} fill={BLUE} {...pen} />
          {[1, 2, 3].map((i) => <line key={i} x1={PAD + i * 70} x2={PAD + i * 70} y1={66} y2={128} stroke={INK} strokeDasharray="4 3" />)}
          {[12, 128].map((y) => (
            <g key={y}>
              <rect x={PAD + 70} y={y} width={70} height={54} fill={YELLOW} {...pen} />
              <Text x={PAD + 105} y={y + 32} size={13} anchor="middle">{said(data.base)}</Text>
            </g>
          ))}
          <Text x={PAD + 292} y={92} size={14}>{said(data.height)} high</Text>
          <Text x={PAD + 292} y={114} size={14}>{said(data.around)} long, opened out</Text>
          {reveal && <Text x={PAD + 175} y={102} size={13} anchor="middle">{said(data.band)}</Text>}
          <Text x={PAD} y={204} fill={MARK}>two ends and the band: {hidden(said(data.result))}</Text>
          <Text x={W - PAD} y={204} size={13} fill={SOFT} anchor="end">not drawn to scale</Text>
        </Frame>
      );
    case "angles":
      return <Angles data={data} reveal={reveal} title={title} />;
    case "overlap": {
      const totals = data.totals as string[];
      const find = String(data.find);
      const on = { either: [1, 1, 1], one: [1, 0, 1], first: [1, 0, 0], second: [0, 0, 1] }[find] ?? [0, 0, 0];
      const lens = "M210 27 A66 66 0 0 1 210 133 A66 66 0 0 1 210 27 Z";
      return (
        <Frame h={196} title={title}>
          <circle cx={171} cy={80} r={66} fill={on[0] ? BLUE : PAPER} />
          <circle cx={249} cy={80} r={66} fill={on[2] ? BLUE : PAPER} />
          <path d={lens} fill={on[1] ? GREEN : PAPER} />
          <circle cx={171} cy={80} r={66} fill="none" {...pen} />
          <circle cx={249} cy={80} r={66} fill="none" {...pen} />
          <Text x={140} y={86} anchor="middle">{hidden(data.first)}</Text>
          <Text x={210} y={86} anchor="middle">{String(data.both)}</Text>
          <Text x={280} y={86} anchor="middle">{hidden(data.second)}</Text>
          <Text x={96} y={40} size={14} anchor="end">{totals[0]}</Text>
          <Text x={324} y={40} size={14}>{totals[1]}</Text>
          <Text x={PAD} y={180} fill={MARK}>coloured: {hidden(data.result)}</Text>
        </Frame>
      );
    }
    case "chance_square": {
      const labels = data.labels as string[];
      const s = 130;
      const [w, h] = [num(data.first) * s, num(data.second) * s];
      return (
        <Frame h={s + 34} title={title}>
          <rect x={PAD} y={14} width={s} height={s} fill={PAPER} {...pen} />
          <rect x={PAD} y={14} width={w} height={s} fill={BLUE} fillOpacity={0.6} />
          <rect x={PAD} y={14 + s - h} width={s} height={h} fill={YELLOW} fillOpacity={0.6} />
          <rect x={PAD} y={14 + s - h} width={w} height={h} fill={GREEN} {...pen} />
          <Text x={PAD + s + 20} y={36} size={14}>across: {labels[0]}, up: {labels[1]}</Text>
          <Text x={PAD + s + 20} y={68} fill={MARK}>the corner where they cross: {hidden(data.want)}</Text>
          <Text x={PAD + s + 20} y={94}>both, as given: {String(data.both)}</Text>
          <Text x={PAD + s + 20} y={126} fill={MARK}>{reveal ? (data.same ? "the same, so neither changes the other" : "not the same, so one changes the other") : "are they the same?"}</Text>
        </Frame>
      );
    }
    case "hops": {
      const [a, b, size] = [val(data.start), val(data.end), Math.abs(val(data.size))];
      const n = size ? Math.abs(b - a) / size : 0;
      const seen = reveal && n <= 24 ? Math.ceil(n - 1e-9) : 1;
      const left = a <= b;
      const x = (v: number) => PAD + 30 + ((left ? v - a : a - v) / (Math.abs(b - a) || 1)) * (SPAN - 60);
      const hop = Math.min(size, Math.abs(b - a));
      return (
        <Frame h={128} title={title}>
          <line x1={PAD} x2={W - PAD} y1={70} y2={70} stroke={INK} strokeWidth={1.8} />
          {list(seen).map((i) => {
            const p = x(a + (left ? 1 : -1) * hop * i);
            const q = Math.min(x(a + (left ? 1 : -1) * hop * (i + 1)), x(b));
            return <path key={i} d={`M${p} 66 Q${(p + q) / 2} 26 ${q} 66`} fill="none" stroke={MARK} strokeWidth={2.2} />;
          })}
          {[data.start, data.end].map((q, i) => (
            <g key={i}>
              <line x1={x(val(q))} x2={x(val(q))} y1={62} y2={78} stroke={INK} strokeWidth={1.8} />
              <Text x={x(val(q))} y={96} anchor="middle">{said(q)}</Text>
            </g>
          ))}
          <Text x={W / 2} y={22} size={14} fill={SOFT} anchor="middle">{said(data.size)} each hop</Text>
          <Text x={W / 2} y={120} fill={MARK} anchor="middle">hops: {hidden(data.count)}</Text>
        </Frame>
      );
    }
    default:
      return null;
  }
}

function Clock({ cx, cy, r, minutes }: { cx: number; cy: number; r: number; minutes: number }) {
  const hand = (deg: number, len: number, width: number, color: string) => {
    const [x, y] = turned(cx, cy, 90 - deg, len);
    return <line x1={cx} y1={cy} x2={x} y2={y} stroke={color} strokeWidth={width} strokeLinecap="round" />;
  };
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill={PAPER} stroke={INK} strokeWidth={2.2} />
      {list(12).map((i) => {
        const [x, y] = turned(cx, cy, 60 - i * 30, r * 0.8);
        return <Text key={i} x={x} y={y + 5} size={14} anchor="middle">{i + 1}</Text>;
      })}
      {hand((minutes / 720) * 360, r * 0.45, 5, INK)}
      {hand((minutes % 60) * 6, r * 0.66, 3, MARK)}
    </g>
  );
}

/** Marks on a line, a beaker, a protractor or a clock face: only the ends are named. */
function Scale({ data, reveal, title }: { data: PictureData; reveal: boolean; title: string }) {
  const spaces = Number(data.spaces);
  const at = num(data.marks) / spaces;
  const each = Math.min(spaces, 400); // more marks than this would only be a grey band
  const [low, high] = [said(data.low), said(data.high)];
  const notes = (x: number, y: number): ReactNode => (
    <>
      <Text x={x} y={y} size={14} fill={SOFT}>{spaces} spaces from {low} to {high}</Text>
      {reveal && <Text x={x} y={y + 22} size={14} fill={SOFT}>each space is {String(data.one)}</Text>}
      <Text x={x} y={y + (reveal ? 48 : 26)} fill={MARK}>here: {reveal ? said(data.value) : "?"}</Text>
    </>
  );
  if (data.look === "beaker") {
    const [x, top, h, w] = [PAD + 90, 16, 180, 110];
    const y = (f: number) => top + h - f * h;
    return (
      <Frame h={214} title={title}>
        <rect x={x} y={y(at)} width={w} height={at * h} fill={BLUE} />
        <path d={`M${x} ${top - 6} V${top + h} H${x + w} V${top - 6}`} fill="none" stroke={INK} strokeWidth={2.2} />
        {list(each + 1).map((i) => <line key={i} x1={x} x2={x + (i % each ? 16 : 28)} y1={y(i / each)} y2={y(i / each)} stroke={INK} strokeWidth={each > 60 ? 0.6 : 1.3} />)}
        <line x1={x} x2={x + w} y1={y(at)} y2={y(at)} stroke={MARK} strokeWidth={2.6} />
        <Text x={x - 8} y={y(0) + 4} size={14} anchor="end">{low}</Text>
        <Text x={x - 8} y={y(1) + 5} size={14} anchor="end">{high}</Text>
        {notes(x + w + 24, 80)}
      </Frame>
    );
  }
  if (data.look === "protractor" || data.look === "clock") {
    const round = data.look === "clock";
    const [cx, cy, r] = round ? [PAD + 96, 104, 88] : [PAD + 132, 138, 116];
    const deg = (f: number) => (round ? 90 - f * 360 : f * 180);
    const [hx, hy] = turned(cx, cy, deg(at), r - 18);
    const x = cx + r + 34;
    return (
      <Frame h={round ? 208 : 172} title={title}>
        {round ? <circle cx={cx} cy={cy} r={r} fill={PAPER} stroke={INK} strokeWidth={2} /> : <path d={`M${cx - r} ${cy} A${r} ${r} 0 0 1 ${cx + r} ${cy} Z`} fill={PAPER} stroke={INK} strokeWidth={2} />}
        {list(each + 1).map((i) => {
          const [a, b] = [turned(cx, cy, deg(i / each), r - (i % each ? 9 : 15)), turned(cx, cy, deg(i / each), r)];
          return <line key={i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={INK} strokeWidth={1.3} />;
        })}
        {!round && <line x1={cx} y1={cy} x2={cx + r - 18} y2={cy} stroke={INK} strokeWidth={3} />}
        <line x1={cx} y1={cy} x2={hx} y2={hy} stroke={MARK} strokeWidth={3} strokeLinecap="round" />
        {!round && <Text x={cx + r} y={cy + 18} size={13} anchor="middle">{low}</Text>}
        {!round && <Text x={cx - r + 6} y={cy + 18} size={13} anchor="middle">{high}</Text>}
        {notes(x, round ? 84 : 70)}
      </Frame>
    );
  }
  const x = (f: number) => PAD + 26 + f * (SPAN - 52);
  return (
    <Frame h={158} title={title}>
      <line x1={x(0) - 14} x2={x(1) + 14} y1={52} y2={52} stroke={INK} strokeWidth={1.8} />
      {list(each + 1).map((i) => <line key={i} x1={x(i / each)} x2={x(i / each)} y1={i % each ? 45 : 40} y2={i % each ? 59 : 64} stroke={INK} strokeWidth={each > 60 ? 0.6 : 1.4} />)}
      <path d={`M${x(at)} 44 l-8 -16 h16 Z`} fill={MARK} />
      <Text x={x(at)} y={22} fill={MARK} anchor="middle">{reveal ? said(data.value) : "?"}</Text>
      <Text x={x(0)} y={82} anchor="middle">{low}</Text>
      <Text x={x(1)} y={82} anchor="middle">{high}</Text>
      <Text x={PAD} y={112} size={14} fill={SOFT}>{spaces} spaces from {low} to {high}{reveal ? `, so each is ${String(data.one)}` : ""}</Text>
    </Frame>
  );
}

/** Angles that go together. The drawing isn't to scale until the answer is shown. */
function Angles({ data, reveal, title }: { data: PictureData; reveal: boolean; title: string }) {
  const parts = data.parts as { text: string; size: string; answer: boolean }[];
  const rule = String(data.rule);
  const name = (p: { text: string; size: string; answer: boolean }) => (reveal && p.answer ? (p.text === "?" ? `${p.size}°` : `${p.text} = ${p.size}°`) : p.text);
  const total = { triangle: 180, straight: 180, right: 90, point: 360, four: 360, equal: 0 }[rule] ?? 0;
  const foot = (y: number) => (
    <>
      <Text x={PAD} y={y} size={14} fill={SOFT}>{rule === "equal" ? "these two are equal" : `together: ${total}°`}</Text>
      {!reveal && <Text x={W - PAD} y={y} size={13} fill={SOFT} anchor="end">not drawn to scale</Text>}
    </>
  );
  const names = (x: number, y: number) => parts.map((p, i) => (
    <g key={i}>
      <rect x={x} y={y + i * 26 - 12} width={14} height={14} rx={2} fill={[BLUE, YELLOW, GREEN, PINK][i % 4]} {...pen} />
      <Text x={x + 22} y={y + i * 26} fill={p.answer ? MARK : INK}>{name(p)}</Text>
    </g>
  ));
  const arc = (cx: number, cy: number, r: number, from: number, to: number, fill: string, key: string | number) => {
    const [a, b] = [turned(cx, cy, from, r), turned(cx, cy, to, r)];
    return <path key={key} d={`M${cx} ${cy} L${a[0]} ${a[1]} A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 0 ${b[0]} ${b[1]} Z`} fill={fill} {...pen} />;
  };
  if (rule === "triangle" || rule === "four") {
    // A real triangle has the real angles, so before the answer is shown it is a plain sketch.
    let pts: [number, number][] = rule === "four" ? [[70, 24], [230, 14], [262, 140], [30, 140]] : [[30, 140], [262, 140], [120, 16]];
    if (reveal && rule === "triangle") {
      const [A, B] = parts.map((p) => (num(p.size) * Math.PI) / 180);
      const peak = Math.sin(B) / Math.sin(A + B); // along the left side, with the base 1 long
      const [px, py] = [peak * Math.cos(A), peak * Math.sin(A)];
      const [l, r] = [Math.min(0, px), Math.max(1, px)];
      const s = Math.min(250 / (r - l), 126 / py);
      pts = [[PAD + 10 - l * s, 146], [PAD + 10 + (1 - l) * s, 146], [PAD + 10 + (px - l) * s, 146 - py * s]];
    }
    const mid = [pts.reduce((t, p) => t + p[0], 0) / pts.length, pts.reduce((t, p) => t + p[1], 0) / pts.length];
    return (
      <Frame h={192} title={title}>
        <polygon points={pts.map((p) => p.join(",")).join(" ")} fill={PAPER} stroke={INK} strokeWidth={1.8} strokeLinejoin="round" />
        {pts.map((p, i) => {
          const d = Math.hypot(mid[0] - p[0], mid[1] - p[1]) || 1;
          return <circle key={i} cx={p[0] + ((mid[0] - p[0]) / d) * 17} cy={p[1] + ((mid[1] - p[1]) / d) * 17} r={6} fill={[BLUE, YELLOW, GREEN, PINK][i % 4]} {...pen} />;
        })}
        {names(330, 60)}
        {foot(182)}
      </Frame>
    );
  }
  if (rule === "equal") {
    const turn = reveal ? Math.min(Math.max(num(parts[0].size), 20), 160) : 55;
    const [ax, ay] = turned(150, 86, turn, 80);
    const [bx, by] = turned(150, 86, turn + 180, 80);
    return (
      <Frame h={204} title={title}>
        {arc(150, 86, 34, 0, turn, BLUE, "a")}
        {arc(150, 86, 34, 180, 180 + turn, YELLOW, "b")}
        <line x1={40} x2={260} y1={86} y2={86} stroke={INK} strokeWidth={2} />
        <line x1={ax} y1={ay} x2={bx} y2={by} stroke={INK} strokeWidth={2} />
        {names(330, 76)}
        {foot(194)}
      </Frame>
    );
  }
  // Angles side by side: along a straight line, inside a square corner, or right round a point.
  const whole = total || 180;
  const [cx, cy, r] = rule === "point" ? [130, 100, 84] : rule === "right" ? [PAD + 30, 146, 124] : [146, 140, 122];
  let turn = 0;
  return (
    <Frame h={rule === "point" ? 222 : 192} title={title}>
      {parts.map((p, i) => {
        const from = turn;
        turn += reveal ? num(p.size) : whole / parts.length;
        return arc(cx, cy, r, from, turn, [BLUE, YELLOW, GREEN, PINK][i % 4], i);
      })}
      {names(330, 64)}
      {foot(rule === "point" ? 212 : 182)}
    </Frame>
  );
}
