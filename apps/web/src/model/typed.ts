// Typed math the board can set up by itself: "15% of 80", "3x + 5 = 20", "area of a circle with
// radius 5 cm". No key, no companion, no guessing: the whole of what was typed has to be one of
// these forms, word for word, or nothing is offered. The engine does all the math, so a reading
// it can't work out isn't offered either.
import type { EngineRequest, EngineResponse } from "../engine/protocol";
import { toRequest } from "./plan";
import type { Setup } from "./setup";
import type { Known, PlanStep, Problem } from "./types";

/** Shown under the box, and tested: each one is set up by the reader below. */
export const EXAMPLES = ["15% of 80", "25% off $60", "3 1/2 ÷ 1/4", "3x + 5 = 20", "5 miles in km", "300 g for 4 people, how much for 6?", "area of a circle, radius 5 cm", "average of 4, 8, 15"];

const N = "[-−]?(?:\\d[\\d,]*(?:\\.\\d+)?(?:\\s\\d+/\\d+|/\\d+)?|\\.\\d+)";
// Any noun counts as a unit, except the little words that join two amounts.
const UNIT = "(?!(?:and|is|or|to|of|for|by|with|at|from|between|x|what|how)\\b)(?:sq(?:uare)? |cubic )?[a-z]+[²³23]?";
/** An amount: "$45", "5 cm", "1 1/2 cups", "80". */
const A = `(?:\\$ ?${N}|${N}(?: ?(?:${UNIT}|%))?)`;
const LIST = `${A}(?:(?:, ?(?:and )?| and )${A})+`;

function amount(raw: string, id: string, label: string): Known {
  const m = new RegExp(`^(\\$ ?)?(${N}) ?(.*)$`, "i").exec(raw.trim())!;
  const value = m[2].replace(/−/g, "-");
  return { id, label, value, original: value, unit: m[1] ? "$" : m[3].trim(), source: raw.trim() };
}

const step = (id: string, op: PlanStep["op"], label: string, inputs: PlanStep["inputs"], params: Record<string, string> = {}): PlanStep => ({ id, op, label, inputs, params });

/** One operation, whose roles are the knowns' own ids. */
const single = (op: PlanStep["op"], label: string, want: string, knowns: Known[], params: Record<string, string> = {}): Setup => ({ want, knowns, steps: [step("answer", op, label, Object.fromEntries(knowns.map((k) => [k.id, k.id])), params)] });
const many = (op: PlanStep["op"], label: string, want: string, raw: string, params: Record<string, string> = {}): Setup => {
  const knowns = (raw.match(new RegExp(A, "gi")) ?? []).map((t, i) => amount(t, `n${i + 1}`, `number ${i + 1}`));
  return { want, knowns, steps: [step("answer", op, label, { parts: knowns.map((k) => k.id) }, params)] };
};
const written = (op: PlanStep["op"], label: string, want: string, params: Record<string, string>): Setup => ({ want, knowns: [], steps: [step("answer", op, label, {}, params)] });

type Form = [RegExp, (m: RegExpExecArray) => Setup | null];
/** A form has to match everything that was typed. "~" stands for an amount. */
const form = (pattern: string, make: (m: string[]) => Setup | null): Form => [new RegExp(`^(?:${pattern.replace(/~/g, `(${A})`)})$`, "i"), (m) => make([...m])];

const percent = (raw: string) => ({ ...amount(raw, "percent", "percent"), unit: "%" });
const P = `(${N}(?: ?%| percent))`;
/** A percent of an amount, then added on or taken off. */
const changed = (pc: string, whole: string, off: boolean, part: string, result: string): Setup => ({
  want: result,
  knowns: [amount(whole, "whole", off ? "before" : "amount"), percent(pc)],
  steps: [step("part", "percent_of", part, { whole: "whole", percent: "percent" }), off ? step("answer", "subtract", result, { whole: "whole", part: "part" }) : step("answer", "add", result, { parts: ["whole", "part"] })],
});

const PLACE = "(whole number|one|ten|hundred|thousand|tenth|hundredth|thousandth)s?";
const PI = "(?:,? (?:use|using|with) (?:pi|π) ?(?:=|as) ?(3\\.14|22/7))?";
const WITH = ",?(?: with| of| and)?(?: an?| the)?";
const round = (pi?: string): Record<string, string> => (pi ? { pi } : {});
const halved = (d: Known): { knowns: Known[]; steps: PlanStep[] } => {
  const two: Known = { id: "two", label: "halves", value: "2", original: "2", unit: "" };
  return { knowns: [{ ...d, id: "across", label: "diameter" }, two], steps: [step("radius", "share", "Radius: half the diameter", { total: "across", by: "two" })] };
};
const circle = (find: "area" | "around", which: string, raw: string, pi?: string): Setup => {
  const label = find === "area" ? "Area of the circle" : "Distance around the circle";
  const want = find === "area" ? "the area" : "the distance around";
  const params = { find, ...round(pi) };
  if (/^r/i.test(which)) return single("circle", label, want, [amount(raw, "radius", "radius")], params);
  const h = halved(amount(raw, "across", "diameter"));
  return { want, knowns: h.knowns, steps: [...h.steps, step("answer", "circle", label, { radius: "radius" }, params)] };
};
const BY = " ?(?:by|x|×) ?";

const FORMS: Form[] = [
  // percents
  form(`${P} of ~`, ([, p, a]) => single("percent_of", `${p} of ${a}`, "the part", [amount(a, "whole", "the whole"), percent(p)])),
  form(`${P} off(?: of)? ~|~ (?:less|minus|with|at) ${P}(?: off)?`, ([, p, a, a2, p2]) => changed(p ?? p2, a ?? a2, true, "What comes off", "What's left to pay")),
  form(`${P} (tip|tax|sales tax) on ~|~ (?:plus|with|and)(?: an?)? ${P} (tip|tax|sales tax)`, ([, p, k, a, a2, p2, k2]) => changed(p ?? p2, a ?? a2, false, `The ${(k ?? k2).toLowerCase()}`, "Total to pay")),
  form("~ (?:is what|as an?) (?:percent|percentage|%) of ~|what percent(?:age)? of ~ is ~", ([, part, whole, whole2, part2]) => asPercent(part ?? part2, whole ?? whole2)),
  form("(?:percent(?:age)? (?:change|increase|decrease) )?from ~ to ~(?: as a percent(?:age)?)?|~ to ~ percent(?:age)? (?:change|increase|decrease)", ([all, a, b, c, d]) => (/percent/i.test(all) ? single("percent_change", "Change against the start", "the percent change", [amount(a ?? c, "original", "before"), amount(b ?? d, "new", "after")]) : null)),

  // everyday amounts
  form("~ for (\\d+)( [a-z]+)?,? (?:how much|how many|what)(?: is it| do i need|) for (\\d+)( [a-z]+)?", ([, a, n, u, n2, u2]) => {
    const [from, to] = [amount(n + (u ?? u2 ?? ""), "from_count", "it serves now"), amount(n2 + (u ?? u2 ?? ""), "to_count", "you want it for")];
    return single("scale", "Scale it", "the new amount", [amount(a, "amount", "amount now"), { ...from, source: n + (u ?? "") }, { ...to, source: n2 + (u2 ?? "") }]);
  }),
  form("(?:split|share|divide) ~ (?:between|among|by|with|into) (\\d+(?: [a-z]+)?)(?: equally| evenly)?|~ (?:split|shared|divided) (?:between|among|into) (\\d+(?: [a-z]+)?)", ([, a, n, a2, n2]) => single("share", "Share it equally", "how much each", [amount(a ?? a2, "total", "to share"), amount(n ?? n2, "by", "shared by")])),
  form(`(?:convert |change )?~ (?:to|in|into) (${UNIT}|fl oz)|how many (${UNIT}) (?:are |is )?(?:there )?in(?: an?)? ~`, ([, a, to, to2, a2]) => single("convert", `In ${to ?? to2}`, `the same amount in ${to ?? to2}`, [amount(a ?? a2, "quantity", "amount")], { to: to ?? to2 })),

  // numbers
  form(`round ~ to (?:the )?(?:nearest )?${PLACE}|~ (?:rounded )?to the nearest ${PLACE}`, ([, a, p, a2, p2]) => single("round_to", `To the nearest ${p ?? p2}`, "the rounded number", [amount(a ?? a2, "number", "number")], { place: place(p ?? p2) })),
  form(`(?:(square|cube) root of |(√|∛))~(?: (?:rounded )?to the nearest ${PLACE})?`, ([, k, sign, a, p]) => {
    const degree = /cube/i.test(k ?? "") || sign === "∛" ? "cube" : "square";
    return single("root", `The ${degree} root`, `the ${degree} root`, [amount(a, "number", "number")], { degree, ...(p ? { place: place(p) } : {}) });
  }),
  form("(?:list )?(?:the |all )*(?:factors|factor pairs) of (\\d+)|is (\\d+) (?:a )?prime(?: number)?", ([, n, n2]) => single("factors", "Its factors", "the factors", [amount(n ?? n2, "number", "number")])),
  form("(\\d+/\\d+) (?:as|to|in) an? decimal(?: form)?", ([, a]) => single("decimal_form", "As a decimal", "the decimal", [amount(a, "number", "fraction")])),
  form(`(?:which(?: one)? is (?:bigger|biggest|greater|greatest|larger|largest|more|smaller|smallest|less|least)[:,]? |compare |order |put in order[:,]? )(${LIST}|${A} or ${A})`, ([, l]) => many("compare", "Put them in order", "which is biggest", l)),
  form("(?:the )?distance (?:between|from) ~ (?:and|to) ~", ([, a, b]) => single("distance", "How far apart", "the distance", [amount(a, "start", "from"), amount(b, "end", "to")])),
  form(`(?:the )?(average|mean|median|range|iqr|interquartile range|mad|mean absolute deviation|first quartile|third quartile)(?: of|:) (${LIST})`, ([, k, l]) => many("summary", `The ${k.toLowerCase()}`, `the ${k.toLowerCase()}`, l, { find: k.toLowerCase() })),

  // shapes
  form(`area of (?:an? )?(?:rectangle|room|wall|floor|rectangular [a-z]+)${WITH} ~${BY}~|(?:an? )?~${BY}~ (?:rectangle|room|wall|floor) area`, ([, a, b, a2, b2]) => single("rectangle_area", "Area of the rectangle", "the area", [...pair(a ?? a2, b ?? b2, "length", "width")])),
  form(`area of (?:an? )?triangle${WITH} base(?: of)? ~,?(?: and)?(?: an?)? height(?: of)? ~`, ([, a, b]) => single("triangle_area", "Area of the triangle", "the area", pair(a, b, "base", "height"))),
  form(`(area|circumference|distance around|perimeter) of (?:an? )?circle${WITH} (radius|diameter)(?: of)? ~${PI}`, ([, k, w, a, pi]) => circle(/area/i.test(k) ? "area" : "around", w, a, pi)),
  form(`(volume|surface area) of (?:an? )?(?:box|rectangular prism|prism|cuboid)${WITH} ~${BY}~${BY}~`, ([, k, a, b, c]) => {
    const [l, w, h] = sameUnit([a, b, c]);
    return single("box", /vol/i.test(k) ? "Volume of the box" : "Surface area of the box", `the ${k.toLowerCase()}`, [amount(l, "length", "length"), amount(w, "width", "width"), amount(h, "height", "height")], { find: /vol/i.test(k) ? "volume" : "surface" });
  }),
  form(`volume of (?:an? )?(cylinder|cone)${WITH} radius(?: of)? ~,?(?: and)?(?: an?)? height(?: of)? ~${PI}`, ([, k, r, h, pi]) => single("round_solid", `Volume of the ${k.toLowerCase()}`, "the volume", pair(r, h, "radius", "height"), { shape: k.toLowerCase(), ...round(pi) })),
  form(`volume of (?:an? )?(?:sphere|ball)${WITH} radius(?: of)? ~${PI}`, ([, r, pi]) => single("sphere", "Volume of the ball", "the volume", [amount(r, "radius", "radius")], round(pi))),
  form(`(?:the )?slope (?:between|through|of the line through|from) \\((${N}), ?(${N})\\) (?:and|to) \\((${N}), ?(${N})\\)`, ([, a, b, c, d]) => single("slope", "Slope of the line", "the slope", [amount(a, "x1", "first x"), amount(b, "y1", "first y"), amount(c, "x2", "second x"), amount(d, "y2", "second y")])),

  // letters
  form("(?:factor|factorise|factorize) (.+)", ([, e]) => (algebra(e) ? written("factor", "Factor it", "the factors", { expr: e }) : null)),
  form("(?:simplify|expand|multiply out) (.+)", ([, e]) => (algebra(e) ? written("simplify", "Simplify it", "the simplest form", { expr: e }) : null)),
  form("(.+?),? (?:when|if|for|at) ([a-z] ?= ?[^ ]+)", ([, e, at]) => (algebra(e) ? written("evaluate_at", "Put the number in", `the value when ${at}`, { expr: e.replace(/^(?:[a-z]\([a-z]\)|y) ?= ?/, ""), at }) : null)),
  form("(?:estimate|about how much is) (.+)", ([, e]) => (sum(e) ? written("estimate", "A quick estimate", "about how much", { expr: signs(e) }) : null)),
];

const place = (p: string) => (/^(whole number|one)$/i.test(p) ? "one" : p.toLowerCase());
const asPercent = (part: string, whole: string) => single("as_percent", "As a percent of the whole", "the percent", pair(part, whole, "part", "whole"));

/** "4 by 5 m" gives both the same unit. */
function sameUnit(raws: string[]): string[] {
  const units = raws.map((r) => amount(r, "", "").unit);
  const last = units[units.length - 1];
  return units.slice(0, -1).every((u) => !u) && last && last !== "$" ? raws.map((r, i) => (i < raws.length - 1 ? `${r.trim()} ${last}` : r)) : raws;
}
const pair = (a: string, b: string, one: string, two: string): [Known, Known] => {
  const [x, y] = sameUnit([a, b]);
  return [{ ...amount(x, one, one), source: a.trim() }, { ...amount(y, two, two), source: b.trim() }];
};

/** Signs written as words, or as an x between numbers. */
const signs = (t: string) =>
  t.replace(/(?<=\d\s*|\)\s*)(?:x|times|multiplied by)(?=\s*[\d(.])/gi, "×").replace(/\s+plus\s+/gi, " + ").replace(/\s+minus\s+/gi, " − ").replace(/\s+(?:divided by|over)\s+/gi, " ÷ ");
const sum = (t: string) => /^[\d\s.,()[\]+−×÷*/^√∛⁰¹²³⁴⁵⁶⁷⁸⁹⁻-]+$/.test(signs(t)) && /[\d)\]⁰¹²³⁴⁵⁶⁷⁸⁹]\s*[+−×÷*/^-]\s*[([√∛−\-.\d]|[√∛]|[⁰¹²³⁴⁵⁶⁷⁸⁹]/.test(signs(t));
/** An expression with single letters in it: no words. */
const algebra = (t: string) => /[a-z]/i.test(t) && /^[\da-z\s.()[\]+−×÷*/^⁰¹²³⁴⁵⁶⁷⁸⁹-]+$/i.test(t) && !/[a-z]{3}/i.test(t);
const letters = (t: string) => new Set(t.match(/[a-z]/gi) ?? []);

const DATE_OR_PHONE = /^(?:\d{1,4}([-/])\d{1,2}\1\d{1,4}|(?:\d{3}-)?\d{3}-\d{4})$/;

/** Everything typed read as math, best reading first. */
export function readTyped(raw: string): Setup[] {
  let t = raw.replace(/\s+/g, " ").trim();
  if (!t || t.length > 300 || DATE_OR_PHONE.test(t)) return [];
  t = t.replace(/^(?:please |can you )?(?:what(?:'s| is| are)|how much is|find|calculate|compute|evaluate|work out)\s+(?!percent|for\b)/i, "").replace(/^(?:the )(?=area|volume|surface|circumference|distance|perimeter|value of)/i, "").replace(/\s*(?:=\s*)?\?+$|\s*=$|(?<=\D|\d)[.!]$/, "").trim();
  const out: Setup[] = [];

  if (sum(t)) {
    const expr = signs(t);
    out.push(written("arithmetic", "Work it out", "the value", { expr }));
    return out;
  }
  for (const [re, make] of FORMS) {
    const m = re.exec(t);
    const s = m && make(m);
    if (s) out.push(s);
  }

  // equations: "3x + 5 = 20", "solve x + y = 10 and x - y = 2", "2x > 8", "7 + ? = 12"
  const eq = signs(t.replace(/^solve(?: for ([a-z]))?[: ]+/i, "").replace(/[,;]? (?:solve|what is|find)(?: for)? [a-z]$/i, ""));
  const parts = eq.split(/\s*(?:;|,| and )\s*/).filter(Boolean);
  const mathy = (e: string) => /^[^=<>≤≥]+(?:=|<=?|>=?|≤|≥)[^=<>≤≥]+$/.test(e) && !/[a-z]{3}/i.test(e) && /^[\da-z\s.?()[\]+−×÷*/^√<>=≤≥⁰¹²³⁴⁵⁶⁷⁸⁹-]+$/i.test(e) && /\d/.test(e);
  if (parts.length === 2 && parts.every((e) => mathy(e) && e.includes("=")) && letters(eq.replace(/ and /, " ")).size === 2) {
    out.push(written("solve_system", "Solve the two together", [...letters(parts.join(" "))].join(" and "), { equation: parts.join("; ") }));
  } else if (parts.length === 1 && mathy(eq)) {
    const equation = !letters(eq).size && (eq.match(/\?/g)?.length ?? 0) > 0 ? eq.replace(/\?/g, "x") : eq;
    const ls = letters(equation);
    if (ls.size === 1 && !equation.includes("?")) {
      const v = eq.includes("?") ? "the missing number" : [...ls][0];
      if (/[<>≤≥]/.test(equation)) out.push(written("solve_inequality", `Solve for ${v}`, v, { equation }));
      else out.push(written("solve_linear", `Solve for ${v}`, v, { equation }), written("solve_quadratic", `Solve for ${v}`, v, { equation }));
    }
  }
  return out;
}

/** The first reading the engine can work out, or null. */
export async function setUpTyped(text: string, evaluate: (r: EngineRequest) => Promise<EngineResponse>): Promise<Setup | null> {
  for (const s of readTyped(text)) {
    const r = await evaluate(toRequest({ ...s, id: "typed", rev: 0 } as Problem));
    if (r.ok) return s;
  }
  return null;
}
