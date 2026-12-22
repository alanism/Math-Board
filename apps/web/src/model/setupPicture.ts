// Plans for test questions answered by reading a picture: a clock, a beaker, a dot plot, a table.
// Each reader takes the numbers the picture shows and names the operation that reads it. Like
// everything in setup.ts these are only proposals: one is used only when the engine, working from
// the picture, gets the test's own answer.
//
// The picture comes from a file, so nothing in it is taken on trust: every value is checked for
// being a number or short text before it is used, and an odd one makes no proposal.
import type { Setup } from "./setup";
import { numeral, plan, type Input, type Part } from "./setupPlan";
import type { FromTest } from "./types";

type P = Record<string, unknown>;

const rec = (v: unknown): P => (v && typeof v === "object" && !Array.isArray(v) ? (v as P) : {});
const recs = (v: unknown): P[] => (Array.isArray(v) ? v.slice(0, 60).map(rec) : []);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v.slice(0, 60) : []);
const text = (v: unknown): string => (typeof v === "string" ? v.slice(0, 200) : "");
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const parts = (values: unknown[], label: string, unit = ""): Input[] => values.map((v, i) => ["parts", `${label} ${i + 1}`, v, unit] as const);

/** "12 miles" as its number and its unit. */
function amount(v: unknown): [string, string] | null {
  const m = /([−-]?\d[\d,]*(?:\.\d+)?(?: \d+\/\d+|\/\d+)?)\s*(%|[a-zA-Z²³]+)?/.exec(text(v));
  return m ? [m[1], /^units?$/.test(m[2] ?? "") ? "" : m[2] ?? ""] : null;
}

/** What a question asks of a list of values. */
function statistic(q: string): [find: string, words: string] | null {
  if (/interquartile|\biqr\b/.test(q)) return ["iqr", "interquartile range"];
  if (/\bq3\b|third quartile/.test(q)) return ["q3", "third quartile"];
  if (/\bq1\b|first quartile/.test(q)) return ["q1", "first quartile"];
  if (/\bmad\b|mean absolute deviation/.test(q)) return ["mad", "mean absolute deviation"];
  if (/most often|\bmode\b/.test(q)) return ["mode", "value that comes most often"];
  if (/\brange\b|than the shortest|than the least/.test(q)) return ["range", "range"];
  if (/\bmedian\b|typical value/.test(q)) return ["median", "median"];
  if (/\bmean\b|shared equally|\baverage\b/.test(q)) return ["mean", "mean"];
  if (/greatest value/.test(q)) return ["greatest", "greatest value"];
  if (/least value/.test(q)) return ["least", "least value"];
  return null;
}

/** "at least 2 5/8", "longer than 4", "exactly 3 1/4", "equal 1.5" */
const condition = (q: string): string | null => {
  const m = /\b(at least|at most|exactly|equal|longer than|shorter than|more than|less than|greater than|taller than)\s+(\d+(?:\.\d+)?(?: \d+\/\d+|\/\d+)?)/.exec(q);
  return m && `${m[1] === "equal" ? "exactly" : m[1]} ${m[2]}`;
};

/** Where every tick is, from the ticks that are labelled. */
function tickValues(labels: unknown[]): number[] | null {
  const at = labels.flatMap((t, i) => {
    const n = numeral(t);
    if (n === null) return [];
    const [whole, part] = n.includes(" ") ? n.split(" ") : n.includes("/") ? ["0", n] : [n, "0"];
    const [a, b] = part.split("/").map(Number);
    return [[i, Number(whole) + (Math.sign(Number(whole)) || 1) * (b ? a / b : a)] as const];
  });
  if (at.length < 2) return null;
  const [[i, a], [j, b]] = [at[0], at[at.length - 1]];
  const one = (b - a) / (j - i);
  if (at.some(([k, v]) => Math.abs(a + (k - i) * one - v) > 1e-6)) return null;
  return labels.map((_, k) => a + (k - i) * one);
}

type Reader = (p: P, q: string, from: FromTest) => (Setup | null)[] | null;

const clockTime = (minutes: number) => `${Math.floor(minutes / 60) % 12 || 12}:${String(minutes % 60).padStart(2, "0")}`;

const time: Reader = (p, q) => {
  if (isNum(p.start_minutes) && isNum(p.end_minutes)) return [plan("how long it takes", { op: "elapsed", label: "From the start to the end", params: { begins: clockTime(p.start_minutes), ends: clockTime(p.end_minutes) } })];
  if (isNum(p.minutes) && isNum(p.hour) && q.includes("past the hour"))
    return [plan("minutes past the hour", { op: "read_scale", label: "Where the long hand points", nums: [["low", "at the 12", 0, "min"], ["high", "all the way round", 60, "min"], ["spaces", "spaces between the numbers", 12], ["marks", "spaces the long hand has passed", p.minutes / 5]], params: { look: "clock" } })];
  return null;
};

const scales: Reader = (p, q) => {
  if (isNum(p.capacity_ml) && isNum(p.tick_ml) && isNum(p.volume_ml) && p.tick_ml > 0)
    return [plan("how much is in it", { op: "read_scale", label: "Where the liquid comes to", nums: [["low", "at the bottom", 0, "ml"], ["high", "at the top mark", p.capacity_ml, "ml"], ["spaces", "spaces from bottom to top", p.capacity_ml / p.tick_ml], ["marks", "spaces filled", p.volume_ml / p.tick_ml]], params: { look: "beaker" } })];
  if (isNum(p.liters) && isNum(p.cup_ml)) return [plan("how many cups", { op: "share", label: "How many cups fit", nums: [["total", "in the jug", p.liters, "L"], ["by", "one cup", p.cup_ml, "ml"]] })];
  if (isNum(p.angle_degrees))
    return [plan("the angle", { op: "read_scale", label: "Read the protractor", nums: [["low", "start of the scale", 0, "°"], ["high", "end of the scale", 180, "°"], ["spaces", "spaces of ten", 18], ["marks", "spaces from 0", p.angle_degrees / 10]], params: { look: "protractor" } })];
  if (isNum(p.total_degrees) && isNum(p.known_degrees) && [90, 180, 360].includes(p.total_degrees))
    return [plan("the other angle", { op: "angles", label: "The other angle", params: { angles: `${p.known_degrees}; ?`, rule: { 90: "right", 180: "straight", 360: "point" }[p.total_degrees]! } })];
  if (isNum(p.start_tick) && isNum(p.end_tick)) return [plan("the length", { op: "distance", label: "From one end to the other", nums: [["start", "where it starts", p.start_tick, "cm"], ["end", "where it ends", p.end_tick, "cm"]] })];
  if (isNum(p.length_a) && isNum(p.length_b)) {
    const [a, b] = [["whole", "the longer bar", Math.max(p.length_a, p.length_b), "cm"], ["part", "the shorter bar", Math.min(p.length_a, p.length_b), "cm"]] as Input[];
    return [plan("how much longer", { op: "subtract", label: "How much longer", nums: [a, b] })];
  }
  if (isNum(p.drawing_cm) && isNum(p.meters_per_cm)) return [plan("the real length", { op: "times", label: "The real length", nums: [["count", "length on the plan", p.drawing_cm, "cm"], ["each", "each centimeter stands for", p.meters_per_cm, "m per cm"]] })];
  if (isNum(p.meters) && q.includes("centimeters")) return [plan("the length in centimeters", { op: "convert", label: "In centimeters", nums: [["quantity", "length", p.meters, "m"]], params: { to: "cm" } })];
  return null;
};

const values: Reader = (p, q) => {
  // Dot plots by tick: how many dots stand over each mark.
  const rows = recs(p.rows).filter((r) => Array.isArray(r.counts));
  const ticks = rows.length && Array.isArray(p.tick_labels) ? tickValues(p.tick_labels) : null;
  const name = text(p.axis_title).replace(/\s*\(.*\)$/, "").toLowerCase() || text(p.unit) || "value";
  if (ticks) {
    const sets = rows.map((r) => list(r.counts).flatMap((c, i) => (isNum(c) && Number.isInteger(c) && c > 0 && c <= 40 && ticks[i] !== undefined ? Array.from({ length: c }, () => ticks[i]) : [])));
    if (p.hidden_dots || sets.some((v) => !v.length)) return null;
    if (sets.length === 2) {
      const [a, b] = sets.map((v, k) => parts(v, text(rows[k].label) || `set ${k + 1}`));
      const [an, bn] = rows.map((r, k) => text(r.label) || `set ${k + 1}`);
      const of = (nums: Input[], who: string, find: string, words: string): Part => ({ op: "summary", label: `${words} of ${who}`, nums, params: { find } });
      const mads = [of(a, an, "mad", "Spread (MAD)"), of(b, bn, "mad", "Spread (MAD)")] as const;
      const means = [of(a, an, "mean", "Mean"), of(b, bn, "mean", "Mean")] as const;
      if (/times as large/.test(q)) return [plan("how many times as spread out", mads[0], mads[1], { op: "times_as", label: "How many times as large", nums: [["this", "", "#s2"], ["than", "", "#s1"]] })];
      if (/how many times the mean absolute/.test(q)) return [plan("how many spreads apart", ...means, mads[0], { op: "groups_apart", label: "How many spreads apart", nums: [["first", "", "#s1"], ["second", "", "#s2"], ["spread", "", "#s3"]] })];
      if (/\bmean\b.*\bgreater than\b/.test(q)) return [plan("the difference between the means", ...means, { op: "subtract", label: "How much greater", nums: [["whole", "", "#s2"], ["part", "", "#s1"]] })];
      return null;
    }
    if (sets.length !== 1) return null;
    if (sets[0].length === 1 && Array.isArray(p.tick_labels)) {
      // One dot: read it off the scale, from the labelled marks on either side.
      const at = ticks.indexOf(sets[0][0]);
      const named = list(p.tick_labels).flatMap((t, i) => (numeral(t) ? [i] : []));
      const [lo, hi] = [named.filter((i) => i <= at).pop(), named.find((i) => i > at)];
      return lo !== undefined && hi !== undefined ? [plan("where the dot is", { op: "read_scale", label: "Read the scale", nums: [["low", "mark before it", ticks[lo]], ["high", "mark after it", ticks[hi]], ["spaces", "spaces between them", hi - lo], ["marks", "spaces along", at - lo]], params: { look: "line" } })] : null;
    }
    return ofValues(sets[0], name, q);
  }
  if (Array.isArray(p.values) && p.values.length > 1) {
    const v = list(p.values);
    if (/\btotal\b/.test(q)) return [plan("the total", { op: "add", label: "All together", nums: parts(v, name) })];
    if (/greater|greatest|least|less|farthest left/.test(q)) return [plan("which one", { op: "compare", label: "In order", nums: parts(v, "number") })];
    return ofValues(v, name, q);
  }
  // Counts by name, or by bin.
  const named = recs(p.categories).map((c) => ({ name: text(c.name), n: c.count }));
  if (named.length) {
    if (/\bin all\b|altogether|total/.test(q)) return [plan("how many in all", { op: "add", label: "All together", nums: named.map((c) => ["parts", c.name, c.n] as const) })];
    const [a, b] = named.filter((c) => c.name && q.includes(c.name.toLowerCase())).sort((x, y) => q.indexOf(x.name.toLowerCase()) - q.indexOf(y.name.toLowerCase()));
    if (a && b && /how many (?:more|fewer)/.test(q)) return [plan("the difference", { op: "subtract", label: "The difference", nums: q.includes("fewer") ? [["whole", b.name, b.n], ["part", a.name, a.n]] : [["whole", a.name, a.n], ["part", b.name, b.n]] })];
    return null;
  }
  const coins = recs(p.coins).filter((c) => c.count !== 0);
  if (coins.length > 1) return [plan("the total value", ...coins.map((c): Part => ({ op: "times", label: `The ${text(c.name)} coins`, nums: [["count", `${text(c.name)} coins`, c.count], ["each", `cents in a ${text(c.name)}`, c.value]] })), { op: "add", label: "All the coins", nums: coins.map((_, i) => ["parts", "", `#s${i + 1}`] as const) })];
  const from = /(\d+) or more/.exec(q);
  if (from && Array.isArray(p.bins)) {
    const bins = recs(p.bins).filter((b) => (isNum(b.lo) ? b.lo : Number(/^\d+/.exec(text(b.label))?.[0] ?? NaN)) >= Number(from[1]));
    return bins.length > 1 ? [plan("how many in those bars", { op: "add", label: `Bars from ${from[1]} up`, nums: bins.map((b) => ["parts", text(b.label) || `from ${String(b.lo)}`, b.count] as const) })] : null;
  }
  return null;
};

function ofValues(v: unknown[], name: string, q: string): (Setup | null)[] | null {
  const where = condition(q);
  if (where && /how many/.test(q) && !/how many \w+ longer/.test(q)) return [plan("how many", { op: "count_where", label: "Count the ones that fit", nums: parts(v, name), params: { where } })];
  const s = statistic(q);
  return s && v.length > 1 ? [plan(`the ${s[1]}`, { op: "summary", label: `The ${s[1]}`, nums: parts(v, name), params: { find: s[0] } })] : null;
}

const boxPlots: Reader = (p, q) => {
  const five = ["min", "q1", "median", "q3", "max"] as const;
  const groups = Array.isArray(p.groups) ? recs(p.groups) : [p];
  if (!groups.length || !groups.every((g) => five.every((k) => isNum(g[k])))) return null;
  if (groups.length === 2 && /how many iqrs? apart/.test(q)) {
    const [a, b] = groups;
    return [plan("how many box lengths apart", { op: "subtract", label: "Length of a box (IQR)", nums: [["whole", "end of the box", a.q3], ["part", "start of the box", a.q1]] }, { op: "groups_apart", label: "How far apart the medians are", nums: [["first", `median, ${text(a.label)}`, a.median], ["second", `median, ${text(b.label)}`, b.median], ["spread", "", "#s1"]] })];
  }
  const s = statistic(q);
  if (groups.length !== 1 || !s || !["iqr", "range", "median", "q1", "q3"].includes(s[0])) return null;
  const [g] = groups;
  return [plan(`the ${s[1]}`, { op: "five_numbers", label: `Read the box plot: ${s[1]}`, nums: [["low", "low end", g.min], ["q1", "box starts", g.q1], ["middle", "line in the box", g.median], ["q3", "box ends", g.q3], ["high", "high end", g.max]], params: { find: s[0] } })];
};

const tables: Reader = (p, q) => {
  const cells = Array.isArray(p.cells) ? list(p.cells).map(list) : [];
  if (cells.length && Array.isArray(p.row_labels) && Array.isArray(p.col_labels)) {
    // A label is named by its words after the verb: "Has a pet" is asked as "have a pet".
    const no = /\b(?:not|no|don't)\b/.test(q);
    const named = (labels: unknown[]) => labels.findIndex((l) => {
      const [first, ...rest] = text(l).toLowerCase().split(" ");
      return rest.length > 0 && q.includes(rest.join(" ")) && (first === "no") === no;
    }) + 1;
    const [r, c] = [named(p.row_labels), named(p.col_labels)];
    if (!/how many/.test(q) || (!r && !c)) return null;
    const find = [r && `row ${r}`, c && `column ${c}`].filter(Boolean).join(" ");
    const [rn, cn] = [p.row_labels, p.col_labels].map((l) => l.map(text));
    return [plan("how many", { op: "two_way", label: "Read the table", nums: cells.flatMap((row, i) => row.map((v, j) => ["parts", `${rn[i]}, ${cn[j]}`.toLowerCase(), v] as const)), params: { columns: String(cells[0].length), find } })];
  }
  // A ratio table or two number lines side by side: one full pair, and one with a "?".
  const pairs = Array.isArray(p.columns) ? recs(p.columns).map((c) => [c.a, c.b]) : Array.isArray(p.marks) ? recs(p.marks).map((m) => [m.top, m.bottom]) : [];
  const names = (Array.isArray(p.row_labels) ? list(p.row_labels) : [p.top_label, p.bottom_label]).map((t) => text(t).toLowerCase());
  const [full, open] = [pairs.find((x) => !x.includes("?")), pairs.find((x) => x.includes("?"))];
  if (full && open) {
    const k = open.indexOf("?");
    return [plan(names[k] || "the missing number", { op: "scale", label: "The same ratio, a different size", nums: [["amount", names[k] || "first", full[k]], ["from_count", `for this many ${names[1 - k]}`, full[1 - k]], ["to_count", `${names[1 - k]} wanted`, open[1 - k]]] })];
  }
  // Two equal fractions with one number missing: the full one says how the open one goes.
  const f = rec(p.fields);
  const fractions = ["base", "scaled"].map((k) => [f[`${k}_numerator`], f[`${k}_denominator`]]);
  const whole = fractions.find((x) => x.every(isNum));
  const holed = fractions.find((x) => x.includes(null));
  if (whole && holed) {
    const k = holed.indexOf(null);
    const what = ["numerator", "denominator"];
    return [plan(`the missing ${what[k]}`, { op: "scale", label: "The same fraction, in other pieces", nums: [["amount", what[k], whole[k]], ["from_count", what[1 - k], whole[1 - k]], ["to_count", `the other ${what[1 - k]}`, holed[1 - k]]] })];
  }
  // One row of values under its headings.
  const [heads, rows] = [list(p.headers), list(p.rows).map(list)];
  if (!heads.length || !rows.length) return null;
  const asked = /\bset ([a-z])\b/.exec(q)?.[1];
  const row = rows.length === 1 ? rows[0] : asked ? rows.find((r) => text(r[0]).toLowerCase() === asked) : undefined;
  if (!row) return null;
  const [xs, ys] = [heads.slice(1), row.slice(1)];
  if (/arithmetic sequence/.test(q)) {
    const at = /a\(n\) = ([−-]?\d+(?:\.\d+)?)/.exec(q)?.[1];
    return [plan(at ? "which term" : "the common difference", { op: "sequence", label: at ? `Which term is ${at}` : "The step from one term to the next", nums: parts(ys, "term"), params: at ? { find: "place", at } : { find: "step" } })];
  }
  if (/when x = 0/.test(q) && ys.length > 1) return [line("start", [xs[0], ys[0]], [xs[1], ys[1]], "the value when x = 0")];
  const change = /change from x = (\d+) to x = (\d+)/.exec(q);
  if (change) {
    const [a, b] = change.slice(1).map((n) => ys[xs.findIndex((x) => numeral(x) === n)]);
    return [plan("the change", { op: "change", label: "From the first to the last", nums: [["start", `at ${change[1]}`, a], ["end", `at ${change[2]}`, b]] })];
  }
  const s = statistic(q);
  return s && !/is removed/.test(q) ? [plan(`the ${s[1]}`, { op: "summary", label: `The ${s[1]}`, nums: parts(ys, text(row[0]).toLowerCase() || "value"), params: { find: s[0] } })] : null;
};

const line = (find: "slope" | "start", [x1, y1]: unknown[], [x2, y2]: unknown[], want: string): Setup | null =>
  plan(want, { op: "slope", label: find === "slope" ? "How much y changes for each 1 in x" : "Where the line starts", nums: [["x1", "first x", x1], ["y1", "first y", y1], ["x2", "second x", x2], ["y2", "second y", y2]], params: { find } });

interface Spot { x: number; y: number; label: string }
const spots = (v: unknown): Spot[] =>
  list(v).flatMap((s) => {
    const o = Array.isArray(s) ? { x: s[0], y: s[1], label: "" } : rec(s);
    return isNum(o.x) && isNum(o.y) ? [{ x: o.x, y: o.y, label: text(o.label) }] : [];
  });

const PAIR = "\\(\\s*([−-]?\\d+(?:\\.\\d+)?)\\s*,\\s*([−-]?\\d+(?:\\.\\d+)?)\\s*\\)";

/** The moves a question tells, in the order it tells them, as move_point writes them. */
function moves(q: string): string {
  const tell = new RegExp(
    [`translated by ${PAIR}`, "translated ((?:\\d+ units? (?:right|left|up|down)(?:,? and )?)+)", "rotated 90° (clockwise|counterclockwise)", "(rotated 180°)", "reflected across the (x-axis|y-axis|line y = [−-]?x)", "dilated[^.]*?scale factor (\\d+(?:\\.\\d+)?)"].join("|"),
    "g",
  );
  return [...q.matchAll(tell)]
    .map((m) => {
      if (m[1]) return `translate ${m[1]} ${m[2]}`;
      if (m[3]) {
        const far = (word: string) => Number(new RegExp(`(\\d+) units? ${word}`).exec(m[3])?.[1] ?? 0);
        return `translate ${far("right") || -far("left")} ${far("up") || -far("down")}`;
      }
      return m[4] ? `rotate 90 ${m[4]}` : m[5] ? "rotate 180" : m[6] ? `reflect ${m[6].replace("line ", "")}` : `dilate ${m[7]}`;
    })
    .join("; ")
    .replace(/−/g, "-");
}

const grids: Reader = (p, q, from) => {
  const polygons = recs(p.polygons).map((g) => spots(g.vertices));
  const points = [...spots(p.points), ...polygons.flat()];
  const by = (name: string) => points.find((s) => s.label.toLowerCase() === name.toLowerCase());
  const xy = (s: Spot): Input[] => [["x", `x of ${s.label || "the point"}`, s.x], ["y", `y of ${s.label || "the point"}`, s.y]];
  const written = new RegExp(PAIR).exec(from.question);
  const told: Spot | undefined = written ? { x: Number(numeral(written[1])), y: Number(numeral(written[2])), label: "" } : undefined;
  if (/quadrant/.test(q)) {
    const s = told ?? (points.length === 1 ? points[0] : undefined);
    return s ? [plan("the quadrant", { op: "quadrant", label: "Which quarter of the grid", nums: xy(s) })] : null;
  }
  const move = moves(q);
  const axis = /\b([xy])-coordinate/.exec(q)?.[1];
  if (move && axis) {
    const name = /(?:vertex|of) ([A-Z])[′']?\?\s*$/.exec(from.question)?.[1];
    const s = (name && by(name)) || (points.length === 1 ? points[0] : told);
    return s ? [plan(`where it lands: its ${axis}`, { op: "move_point", label: "Move the point", nums: xy(s), params: { move } })] : null;
  }
  if (move && /length/.test(q)) {
    const m = /length (\d+(?:\.\d+)?)/.exec(q);
    return m && /^dilate [\d.]+$/.test(move) ? [plan("the new length", { op: "resize", label: "The length after scaling", nums: [["length", "the length", m[1]], ["factor", "scale factor", move.slice(7)]] })] : null;
  }
  if (/scale factor/.test(q) && polygons.length === 2 && polygons.every((g) => g.length)) {
    const [a, b] = polygons.map((g) => g[0]);
    const k = a.x ? "x" : "y";
    return [plan("the scale factor", { op: "scale_factor", label: "What it multiplied by", nums: [["before", `${k} of ${a.label}`, a[k]], ["after", `${k} of ${b.label}`, b[k]]] })];
  }
  if (/vertex d\b/.test(q) && points.length === 3 && axis) {
    const nums = points.flatMap((s, i) => [[`x${i + 1}`, `x of ${s.label}`, s.x], [`y${i + 1}`, `y of ${s.label}`, s.y]] as Input[]);
    return [plan(`the ${axis} of the last corner`, { op: "fourth_corner", label: "The last corner", nums, params: { find: axis } })];
  }
  if (axis && points.length === 1 && !/reflect|image/.test(q)) return null; // read straight off: nothing to work out
  // Two places, and how far it is between them.
  const side = /length of side ([a-z])([a-z])/.exec(q);
  const ends = side ? [by(side[1]), by(side[2])] : points.filter((s) => s.label && new RegExp(`\\b${s.label.toLowerCase().replace(/[^\w ]/g, "")}\\b`).test(q)).filter((s) => s.x || s.y).sort((a, b) => q.indexOf(a.label.toLowerCase()) - q.indexOf(b.label.toLowerCase())).slice(0, 2);
  const [a, b] = ends;
  if (!a || !b || !/how many (?:units|blocks)|length of side|perimeter/.test(q)) return null;
  const along = (k: "x" | "y"): Part => ({ op: "distance", label: k === "x" ? "Across" : "Up or down", nums: [["start", `${k} of ${a.label}`, a[k]], ["end", `${k} of ${b.label}`, b[k]]] });
  if (/perimeter/.test(q)) return [plan("all the way round", along("x"), along("y"), { op: "rectangle_around", label: "All the way round", nums: [["length", "", "#s1"], ["width", "", "#s2"]] })];
  if (a.y === b.y) return [plan("how far apart", along("x"))];
  if (a.x === b.x) return [plan("how far apart", along("y"))];
  return /first along/.test(q) ? [plan("the whole walk", along("x"), along("y"), { op: "add", label: "Both parts of the walk", nums: [["parts", "", "#s1"], ["parts", "", "#s2"]] })] : null;
};

const lines: Reader = (p, q, from) => {
  const points = spots(p.points);
  const curve = recs(p.curves ?? p.lines);
  const [a, b] = points;
  const given = /y = ([−-]?\d*(?:\.\d+)?)x/.exec(from.question)?.[1];
  const turn = /\b(parallel|perpendicular)\b/.exec(q)?.[1];
  if (turn && given && a && curve.length === 1) {
    const slope = given === "" ? "1" : /^[−-]$/.test(given) ? "-1" : given;
    const find = /slope/.test(q) ? "slope" : "start";
    return [plan(find === "slope" ? "the slope" : "the y-intercept", { op: "line_through", label: find === "slope" ? `Slope of the ${turn} line` : `Where the ${turn} line crosses the y-axis`, nums: [["slope", "slope of the given line", slope], ["x", "x of the point", a.x], ["y", "y of the point", a.y]], params: { direction: turn, find } })];
  }
  if (curve.length > 1 || recs(p.triangles).length) return null;
  // A line through the origin needs only one point.
  const start: Spot | undefined = b ? a : a && /proportional|origin|speed/.test(q) ? { x: 0, y: 0, label: "" } : undefined;
  const end = b ?? a;
  if (!start || !end) return null;
  const at = /when x = (\d+(?:\.\d+)?)/.exec(q)?.[1];
  if (at && !b) return [plan(`y when x = ${at}`, { op: "scale", label: `y when x is ${at}`, nums: [["amount", "y at the point", end.y], ["from_count", "x at the point", end.x], ["to_count", "x wanted", at]] })];
  const nums: Input[] = [["x1", "first x", start.x], ["y1", "first y", start.y], ["x2", "second x", end.x], ["y2", "second y", end.y]];
  const slope: Part = { op: "slope", label: "How much y changes for each 1 in x", nums, params: { find: "slope" } };
  const from0: Part = { op: "slope", label: "Where the line crosses the y-axis", nums, params: { find: "start" } };
  if (/x-intercept|reach 0/.test(q)) return [plan("where the line reaches 0", slope, from0, { op: "line_zero", label: "Where the line reaches 0", nums: [["slope", "", "#s1"], ["start", "", "#s2"]] })];
  if (/y-intercept/.test(q)) return [plan("the y-intercept", from0)];
  return /slope|change each|speed|constant of proportionality/.test(q) ? [plan("the rate of change", slope)] : null;
};

const numberLines: Reader = (p, q, from) => {
  const jump = /jump size: (\d+(?:\/\d+)?)/i.exec(text(p.caption))?.[1];
  if (jump) return [plan("how many jumps", { op: "share", label: "How many jumps fit", nums: [["total", "the marked point", recs(p.points)[0]?.label], ["by", "one jump", jump]] })];
  if (isNum(p.min) && isNum(p.max) && isNum(p.tick_count) && p.tick_count > 1 && p.max > p.min) {
    const [lo, spaces] = [p.min, p.tick_count - 1];
    const at = recs(p.points).flatMap((s) => (isNum(s.tick) ? [{ v: lo + (s.tick * (p.max as number - lo)) / spaces, tick: s.tick, name: text(s.label) || "the point" }] : []));
    const [a, b] = at;
    if (!a) return null;
    if (/same distance/.test(q)) return [plan("the number on the other side of 0", { op: "opposite", label: "As far on the other side of 0", nums: [["number", a.name, a.v]] })];
    if (b && /distance between/.test(q)) return [plan("how far apart", { op: "distance", label: "From one to the other", nums: [["start", a.name, a.v], ["end", b.name, b.v]] })];
    if (b && at.length === 2 && /greater number|lesser number/.test(q)) return [plan("which one", { op: "compare", label: "In order", nums: at.map((s) => ["parts", s.name, s.v] as const) })];
    if (at.length === 1 && /from 0\?/.test(q)) return [plan("how far from 0", { op: "distance", label: "How far from 0", nums: [["start", "zero", 0], ["end", a.name, a.v]] })];
    if (at.length === 1 && /what (?:decimal|number) does/.test(q)) return [plan("the number at the point", { op: "read_scale", label: "Read the number line", nums: [["low", "first mark", lo], ["high", "last mark", p.max], ["spaces", "spaces between them", spaces], ["marks", "spaces along", a.tick]], params: { look: "line" } })];
    return null;
  }
  if (isNum(p.depth)) return [plan("the elevation", { op: "opposite", label: "Below 0 instead of above", nums: [["number", "how deep", p.depth, "m"]] })];
  if (isNum(p.point) && /distance/.test(q)) return [plan("how far from 0", { op: "distance", label: "How far from 0", nums: [["start", "zero", 0], ["end", "the point", p.point]] })];
  if (isNum(p.start) && isNum(p.change)) return [plan("where it ends", { op: "arithmetic", label: "Start, then move", params: { expr: `${p.start} + ${p.change < 0 ? `(${p.change})` : p.change}` } })];
  const step = /(?:forward by|is) (\d+)(?:\.| more than)/.exec(q)?.[1];
  if (isNum(p.start) && step) return [plan("the next number", { op: "arithmetic", label: "One step on", params: { expr: `${p.start} + ${step}` } })];
  const place = { 10: "ten", 100: "hundred", 1000: "thousand" }[isNum(p.place) ? p.place : 0];
  if (isNum(p.number) && place) return [plan(`the nearest ${place}`, { op: "round_to", label: `To the nearest ${place}`, nums: [["number", "the number", p.number]], params: { place } })];
  if (isNum(p.radicand) && /tenth/.test(q)) return [plan("the square root", { op: "root", label: "The side of a square this big", nums: [["number", "the number", p.radicand]], params: { place: "tenth" } })];
  if (isNum(p.exponent_a) && isNum(p.exponent_b) && from.picture && list(p.labels).some((l) => /×/.test(text(l)))) return [plan("the exponent", { op: "power_rule", label: "How many tens multiplied in all", nums: [["first", "first exponent", p.exponent_a], ["second", "second exponent", p.exponent_b]], params: { rule: "multiply" } })];
  return null;
};

const blocks: Reader = (p, q) => {
  const named = ([["hundreds", p.hundreds ?? p.flats], ["tens", p.tens ?? p.rods], ["ones", p.ones ?? p.units]] as const).filter(([, n]) => isNum(n) && n >= 0);
  if (named.length > 1) {
    const find = /how many (tens|hundreds) are/.exec(q)?.[1];
    if (find || /what number/.test(q)) return [plan(find ? `how many ${find}` : "the number", { op: "place_value", label: find ? "Trade ten for one of the next" : "Put the places together", nums: named.map(([k, n]) => ["parts", k, n] as const), params: { places: named.map(([k]) => k).join(", "), ...(find ? { find } : {}) } })];
  }
  if (isNum(p.positive) && isNum(p.negative)) return [plan("how many more tiles", { op: "zero_pairs", label: "Pair them up to make 0", nums: [["plus", "+ tiles", p.positive], ["minus", "− tiles", p.negative]] })];
  if (isNum(p.shaded)) return [plan("the decimal", { op: "arithmetic", label: "Out of a hundred", params: { expr: `${p.shaded}/100` } })];
  const widths = recs(p.parts).map((x) => text(x.width_label));
  const [area, known] = [amount(p.total_label), widths.find((w) => numeral(w))];
  if (area && known && widths.length === 2 && widths.includes("?")) return [plan("the missing width", { op: "share", label: "The whole width", nums: [["total", "area", area[0]], ["by", "how tall it is", p.height_label]] }, { op: "subtract", label: "Take off the part we know", nums: [["whole", "", "#s1"], ["part", "the known part", known]] })];
  if (p.row_label && p.col_label && /what is the product/.test(q) && numeral(p.row_label) && numeral(p.col_label)) return [plan("the product", { op: "arithmetic", label: "A part of a part", params: { expr: `${text(p.row_label)} × ${text(p.col_label)}` } })];
  if (isNum(p.shaded_rows) && isNum(p.shaded_cols) && /shaded both/.test(q)) return [plan("cells shaded both ways", { op: "times", label: "Rows of shaded cells", nums: [["count", "shaded rows", p.shaded_rows], ["each", "shaded in each row", p.shaded_cols]] })];
  if (isNum(p.rows) && isNum(p.cols) && p.removed === 0) return [plan("how many in all", { op: "times", label: "Rows of the same size", nums: [["count", "rows", p.rows], ["each", "in each row", p.cols]] })];
  const machine = /^([×÷]) (\d+(?:\.\d+)?), then ([+−-]) (\d+(?:\.\d+)?)$/.exec(text(p.rule));
  const out = recs(p.rows).find((r) => r.input === "?");
  if (machine && out && numeral(out.output)) return [plan("what went in", { op: "solve_linear", label: "Undo the machine", params: { equation: `x ${machine[1]} ${machine[2]} ${machine[3]} ${machine[4]} = ${numeral(out.output)}` } })];
  return null;
};

const fractionBars: Reader = (p, q) => {
  const bars = recs(p.bars).filter((b) => isNum(b.parts));
  const [a, b] = bars;
  if (!a) return null;
  if (b && isNum(a.shaded) && b.shaded === null) return [plan("parts to shade", { op: "scale", label: "The same amount, cut finer", nums: [["amount", "parts shaded", a.shaded], ["from_count", "out of", a.parts], ["to_count", "parts in the other bar", b.parts]] })];
  return /in all/.test(q) && bars.every((x) => isNum(x.shaded)) ? [plan("the total", { op: "arithmetic", label: "All together", params: { expr: bars.map((x) => `${String(x.shaded)}/${String(x.parts)}`).join(" + ") } })] : null;
};

const percentBars: Reader = (p, q) => {
  const segments = recs(p.segments);
  const whole = amount(text(p.whole_label).split(":")[1])?.[0];
  const $ = text(p.whole_label).includes("$") || segments.some((s) => text(s.label).includes("$")) ? "$" : "";
  const asked = segments.find((s) => text(s.label).includes("?"));
  if (!whole) {
    const [seg] = segments;
    const m = /(\d+(?:\.\d+)?)% = (\d+(?:\.\d+)?)|\$(\d+(?:\.\d+)?) = \d+%/.exec(text(seg?.label));
    const off = /(\d+)% off/.exec(q)?.[1];
    if (m?.[3] && off) return [plan("the price before", { op: "before_change", label: "Before the discount", nums: [["after", "price now", m[3], "$"], ["percent", "taken off", off, "%"]], params: { change: "down" } })];
    return m?.[1] ? [plan("the whole", { op: "whole_from", label: "From the part to the whole", nums: [["part", "the part", m[2], $], ["share", "its share", m[1], "%"]] })] : null;
  }
  if (!asked || !isNum(asked.from) || !isNum(asked.to)) return null;
  const now = /to \$?(\d+(?:\.\d+)?) = \?%/.exec(text(asked.label))?.[1];
  if (now) return [plan("the percent change", { op: "percent_change", label: "The change, against the start", nums: [["original", "at first", whole, $], ["new", "now", now, $]] })];
  return [plan("that part", { op: "percent_of", label: "That share of the whole", nums: [["whole", "the whole", whole, $], ["percent", "its share", asked.to - asked.from, "%"]] })];
};

const tapes: Reader = (p, q) => {
  const total = amount(p.total_label);
  const two = recs(p.tapes);
  if (two.length === 2 && two.every((t) => isNum(t.units))) {
    const [a, b] = two.map((t) => ({ name: text(t.label), n: t.units }));
    if (/ratio of .* fraction/.test(q)) {
      const flip = q.indexOf(`ratio of ${b.name}`) >= 0;
      const [x, y] = flip ? [b, a] : [a, b];
      return [plan("the ratio as a fraction", { op: "ratio_fraction", label: "The ratio as a fraction", nums: [["this", x.name, x.n], ["other", y.name, y.n]], params: { find: /to all\b/.test(q) ? "all" : "to" } })];
    }
    const mine = [a, b].find((t) => q.includes(`how many ${t.name}`));
    const rest = mine === a ? b : a;
    return mine && total ? [plan(`how many ${mine.name}`, { op: "ratio_share", label: `The share of ${mine.name}`, nums: [["total", "all of them", total[0]], ["this", `parts of ${mine.name}`, mine.n], ["rest", `parts of ${rest.name}`, rest.n]] })] : null;
  }
  if (two.length === 1 && isNum(two[0].units) && isNum(two[0].shaded_units)) {
    const share = `${two[0].shaded_units}/${two[0].units}`;
    const part = amount(text(two[0].label).split("=")[1]);
    if (part) return [plan("the whole", { op: "whole_from", label: "From the part to the whole", nums: [["part", "the part", part[0], part[1]], ["share", "its share of the whole", share]] })];
    return total ? [plan("that part", { op: "arithmetic", label: "That share of the whole", params: { expr: `${share} × ${total[0]}` } })] : null;
  }
  const bars = recs(p.bars).map((b) => ({ name: text(b.label), segments: recs(b.segments) }));
  if (bars.length === 1 && total) {
    const known = bars[0].segments.filter((s) => numeral(s.label));
    const missing = bars[0].segments.filter((s) => s.label === "?");
    if (known.length !== 1 || !missing.length) return null;
    const rest: Part = { op: "subtract", label: "What is left", nums: [["whole", "all of it", total[0]], ["part", "the part we know", known[0].label]] };
    return missing.length === 1 ? [plan("the rest", rest)] : [plan("one of the equal parts", rest, { op: "share", label: "Split equally", nums: [["total", "", "#s1"], ["by", "equal parts", missing.length]] })];
  }
  if (bars.length === 2) {
    const [a, b] = bars.map((x) => x.segments);
    const times = b.length;
    const more = /(\d+) more/.exec(text(b[b.length - 1]?.label));
    if (a.length === 1 && a[0].label === "?" && total && b.length > 1) return [plan("the smaller amount", { op: "ratio_share", label: "One part of them all", nums: [["total", "all of them", total[0]], ["this", "parts in the smaller", 1], ["rest", "parts in the larger", times]] })];
    if (a.length === 1 && a[0].label === "?" && more) return [plan("the smaller amount", { op: "share", label: "The extra, split into its equal parts", nums: [["total", "how many more", more[1]], ["by", "equal parts in the extra", b[b.length - 1].units]] })];
    if (/how many times as/.test(q) && a.length === 1 && b.length === 1) return [plan("how many times as long", { op: "times_as", label: "How many times as long", nums: [["this", bars[1].name, b[0].label], ["than", bars[0].name, a[0].label]] })];
    if (/times as long/.test(q) && a.length === 1 && b.length > 1 && b.every((s) => !s.label)) return [plan("the longer length", { op: "times", label: "That many copies", nums: [["count", "copies", times], ["each", bars[0].name, a[0].label]] })];
  }
  return null;
};

const figures: Reader = (p, q, from) => {
  const d = p.dims ? rec(p.dims) : p;
  const u = text(p.unit) || (p.dims ? "" : "cm");
  const area = u && `${u}²`;
  const box = (g: P, name: string): Part => ({ op: "box", label: `Volume of ${name}`, nums: [["length", `length, ${name}`, g.length, u], ["width", `width, ${name}`, g.width, u], ["height", `height, ${name}`, g.height, u]], params: { find: "volume" } });
  const both: Part = { op: "add", label: "Together", nums: [["parts", "", "#s1"], ["parts", "", "#s2"]] };
  const prisms = recs(p.prisms);
  if (prisms.length === 2 && /volume/.test(q)) return [plan("the total volume", box(prisms[0], "the first box"), box(prisms[1], "the second box"), both)];
  if (isNum(p.rows) && isNum(p.columns) && /area/.test(q)) return [plan("the area", { op: "rectangle_area", label: "Rows of squares", nums: [["length", "squares in a row", p.columns, "cm"], ["width", "rows", p.rows, "cm"]] })];
  if (isNum(d.length) && isNum(d.width)) {
    if (/perimeter/.test(q)) return [plan("all the way round", { op: "rectangle_around", label: "All the way round", nums: [["length", "length", d.length, u], ["width", "width", d.width, u]] })];
    if (isNum(d.height) && /unit cubes/.test(q)) return [plan("how many cubes", { op: "box", label: "Layers of cubes", nums: [["length", "length", d.length], ["width", "width", d.width], ["height", "height", d.height]], params: { find: "volume" } })];
  }
  if (p.shape === "stepped" && /volume/.test(q)) return [plan("the volume", box({ length: d.bottom_length, width: d.width, height: d.bottom_height }, "the bottom part"), box({ length: d.top_length, width: d.width, height: d.top_height }, "the top part"), both)];
  if (p.shape === "house" && /area/.test(q)) return [plan("the whole area", { op: "rectangle_area", label: "The rectangle", nums: [["length", "width", d.width, u], ["width", "height of the rectangle", d.height, u]] }, { op: "triangle_area", label: "The triangle on top", nums: [["base", "width", d.width, u], ["height", "height of the triangle", d.roof, u]] }, both)];
  if (p.shape === "tri_prism" && /volume/.test(q)) return [plan("the volume", { op: "triangle_area", label: "Area of the end", nums: [["base", "base of the triangle", d.base, u], ["height", "height of the triangle", d.height, u]] }, { op: "prism", label: "Volume of the prism", nums: [["base", "", "#s1"], ["height", "how long it is", d.length, u]], params: { shape: "prism" } })];
  if (p.shape === "tri_prism" && /surface/.test(q))
    return [plan("the surface area", { op: "triangle_area", label: "Area of one end", nums: [["base", "one short side", d.leg_a, u], ["height", "other short side", d.leg_b, u]] }, { op: "add", label: "Round the edge of the end", nums: [["parts", "one short side", d.leg_a, u], ["parts", "other short side", d.leg_b, u], ["parts", "longest side", d.hypotenuse, u]] }, { op: "prism_surface", label: "Two ends and the band", nums: [["base", "", "#s1"], ["around", "", "#s2"], ["height", "how long it is", d.length, u]] })];
  const labels = [p.length_label, p.width_label, p.height_label].map(amount);
  const volume = /volume (\d+(?:\.\d+)?)/i.exec(text(p.note))?.[1];
  const [l, w, h] = labels;
  if (l && w && h && /volume/.test(q)) return [plan("the volume", { op: "box", label: "Volume of the box", nums: [["length", "length", ...l], ["width", "width", ...w], ["height", "height", ...h]], params: { find: "volume" } })];
  if (l && w && !h && volume) return [plan("the third edge", { op: "rectangle_area", label: "Area of the bottom", nums: [["length", "one edge", ...l], ["width", "other edge", ...w]] }, { op: "find_height", label: "How high it must be", nums: [["volume", "volume", volume, `${l[1]}³`], ["base", "", "#s1"]], params: { shape: "prism" } })];
  const pi = /3\.14\b/.test(q) ? { pi: "3.14" } : undefined;
  const shape = text(p.solid);
  if (p.height_unknown === true && volume && ["cone", "cylinder"].includes(shape)) return [plan("the height", { op: "circle", label: "Area of the round base", nums: [["radius", "radius", d.radius, u]], params: { find: "area", ...pi } }, { op: "find_height", label: "How high it must be", nums: [["volume", "volume", volume, u && `${u}³`], ["base", "", "#s1"]], params: { shape } })];
  if (p.cut === "parallel" && shape === "cylinder" && /area/.test(q)) return [plan("the area of the cut", { op: "circle", label: "The cut is a circle like the base", nums: [["radius", "radius", d.radius, u]], params: { find: "area", ...pi } })];
  const given = /(circumference|area) (?:of the circle )?(?:is )?(\d+(?:\.\d+)?)/i.exec(text(p.note));
  const size = /\bwhat is its (radius|diameter)\b/.exec(q)?.[1];
  if (given && size) return [plan(`the ${size}`, { op: "circle_size", label: `The ${size}`, nums: [["given", given[1].toLowerCase(), given[2], given[1].toLowerCase() === "area" ? area : u]], params: { known: given[1].toLowerCase() === "area" ? "area" : "around", find: size, ...pi } })];
  const [legs, long] = [list(p.legs), p.hypotenuse];
  const [edge, tall] = list(p.labels).map(amount);
  if (shape === "pyramid" && edge && tall && /square base/.test(q)) return [plan("the volume", { op: "times", label: "Squares in the base", nums: [["count", "edge of the base", edge[0]], ["each", "edge of the base", edge[0]]] }, { op: "prism", label: "Volume of the pyramid", nums: [["base", "", "#s1"], ["height", "height", tall[0]]], params: { shape: "pyramid" } })];
  const ratio = /\b(sin|cos|tan) θ/.exec(from.question)?.[1];
  if (ratio && legs.length === 2) return [plan(`${ratio} θ`, { op: "trig_ratio", label: `${ratio} θ`, nums: [["opposite", "across from the angle", legs[1]], ["adjacent", "next to the angle", legs[0]], ["hypotenuse", "longest side", long]], params: { find: ratio } })];
  // Two figures of the same shape: a side of each that match, and the one that's missing.
  const [first, second] = [list(rec(p.first).labels), list(rec(p.second).labels)];
  const k = second.indexOf("?");
  const j = second.findIndex((t, i) => i !== k && numeral(t) !== null && numeral(first[i]) !== null);
  if (k >= 0 && j >= 0) return [plan("the missing side", { op: "scale", label: "Every side grows by the same factor", nums: [["amount", "matching side", first[k]], ["from_count", "a side of the first", first[j]], ["to_count", "the same side of the second", second[j]]] })];
  const real = rec(p.actual);
  const [paper, ground] = text(p.scale_label).split(":").map(amount);
  const wide = amount(real.width_label);
  const long2 = amount(real.height_label);
  if (paper && ground && wide) {
    const drawn = (v: [string, string], label: string): Part => ({ op: "scale", label, nums: [["amount", "on the drawing", ...paper], ["from_count", "stands for", ...ground], ["to_count", label.toLowerCase(), ...v]] });
    if (/area/.test(q) && long2) return [plan("the area on the drawing", drawn(wide, "Width"), drawn(long2, "Length"), { op: "rectangle_area", label: "Area on the drawing", nums: [["length", "", "#s1"], ["width", "", "#s2"]] })];
    return [plan("the length on the drawing", drawn(wide, "Real length"))];
  }
  return null;
};

const angleFigures: Reader = (p, q) => {
  const texts = (v: unknown[]) => v.map(text).filter((t) => /^[\dx+−\-. ?°]{1,16}$/.test(t)).join("; ");
  const find = /measure of the (first|second|third) angle/.exec(q)?.[1] ?? "";
  const go = (rule: string, angles: string) => (angles.includes(";") ? plan("the angle", { op: "angles", label: "The missing angle", params: { angles, rule, ...(find && !angles.includes("?") ? { find } : {}) } }) : null);
  if (p.kind === "angle_lines") return [go(p.mode === "crossing" ? "vertical" : "straight", texts(recs(p.labels).map((l) => l.text)))];
  if (p.kind === "triangle_angles" && !p.exterior) return [go("triangle", texts(["A", "B", "C"].map((k) => rec(p.labels)[k])))];
  // Two of the eight angles along a line that crosses two parallels are equal, or make a straight
  // angle; which one it is shows in the numbering: 1 to 4 round one crossing, 5 to 8 round the other.
  const marks = recs(p.marks);
  if (p.kind === "transversal" && marks.length === 2 && marks.every((m) => isNum(m.pos))) {
    const big = (n: number) => [1, 4, 5, 8].includes(n);
    return [go(big(marks[0].pos as number) === big(marks[1].pos as number) ? "corresponding" : "straight", texts(marks.map((m) => m.text)))];
  }
  return null;
};

const chances: Reader = (p, q) => {
  const spinners = recs(p.spinners).map((s) => list(s.sections).map(text));
  const spun = /(?:spun|rolled|flipped)[^.]*? (\d+) times\.[^.]*? (\d+) times/.exec(q);
  if (spun) return [plan("the chance, from what happened", { op: "probability", label: "Out of all the tries", nums: [["ways", "times it happened", spun[2]], ["total", "tries", spun[1]]] })];
  const on = /lands? on (\w+)/.exec(q)?.[1];
  if (on && spinners.length === 1) return [plan("the chance", { op: "probability", label: "Out of all the sections", nums: [["ways", `${on} sections`, spinners[0].filter((s) => s.toLowerCase() === on).length], ["total", "sections in all", spinners[0].length]] })];
  const sum = /sum of (\d+)/.exec(q)?.[1];
  if (sum && spinners.length > 1) return [plan("how many ways", { op: "outcomes", label: "Every way they can land", nums: parts(spinners.map((s) => s.length), "sides on die"), params: { sum } })];
  const menu = list(p.items).map((t) => /^([^:]+): (.+,.+)$/.exec(text(t)));
  if (/how many different/.test(q) && menu.length > 1 && menu.every(Boolean)) return [plan("how many ways", { op: "outcomes", label: "One of each kind", nums: menu.map((m) => ["parts", m![1].toLowerCase(), m![2].split(",").length] as const) })];
  return null;
};

const READERS: Reader[] = [time, scales, boxPlots, values, tables, grids, lines, numberLines, blocks, fractionBars, percentBars, tapes, figures, angleFigures, chances];

/** Every plan the question's picture suggests. */
export function fromPicture(q: FromTest): Setup[] {
  const par = rec(q.picture?.params);
  if (!q.picture) return [];
  const words = q.question.toLowerCase();
  return READERS.flatMap((read) => read(par, words, q) ?? []).filter((s): s is Setup => !!s);
}
