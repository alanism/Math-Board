// Plans for test questions whose words, or the lines on their card, follow a familiar pattern:
// "Solve for x", two plans with a fee and a rate, a discount, a table of steps with a mistake in
// it. As in setup.ts these are proposals, used only when the engine gets the test's answer.
import { MINUS, NUM, given, plan, type Part } from "./setupPlan";
import type { Setup } from "./setup";
import type { FromTest } from "./types";
import { choicesOf } from "./results";

const EXPR = "[\\d\\sa-z.()+−×÷*/^√∛⁰¹²³⁴-⁹⁻-]+";
const isExpr = (t: string) => new RegExp(`^${EXPR}$`).test(t) && /\d/.test(t);
const POWER = "⁰¹²³⁴⁵⁶⁷⁸⁹";
const raised = (t: string) => [...t].map((c) => (c === "⁻" ? "-" : String(POWER.indexOf(c)))).join("");
const strip = (t: string) => t.trim().replace(/[.,;?]+$/, "").trim();

/** The card's own lines, without the numbers of a list of choices. */
export function cardLines(q: FromTest): string[] {
  const par = q.picture?.params ?? {};
  return [par.lines, par.items].flatMap((l) => (Array.isArray(l) ? l.slice(0, 20) : [])).filter((l): l is string => typeof l === "string").map((l) => l.slice(0, 200));
}

const single = (want: string, part: Part) => plan(want, part);

export function fromWords(q: FromTest): Setup[] {
  const text = q.question;
  const low = text.toLowerCase();
  const lines = cardLines(q);
  const card = lines.join("\n");
  const out: (Setup | null)[] = [];
  const money = (t: string) => [...t.matchAll(/\$(\d[\d,]*(?:\.\d+)?)/g)].map((m) => m[1]);

  // An expression to open out, asked about by its number of x's or its constant.
  if (/coefficient of x|constant term/.test(low)) {
    const expr = lines.map((l) => l.replace(/^[A-Z] = /, "")).find((l) => !/[?=]/.test(l) && isExpr(l));
    if (expr) out.push(single("the simplest form", { op: "simplify", label: "Open the brackets and gather", params: { expr } }));
  }
  // Two equations, then one with a multiple of the other added to it.
  const combine = new RegExp(`Equation 2 \\+ \\(?(${NUM})\\)? × Equation 1`).exec(text)?.[1];
  const numbered = [...text.matchAll(/Equation ([12]): ([^;]+?)(?=;|\.|$)/g)].map((m) => m[2]);
  if (combine && numbered.length >= 2) out.push(single("the new equation", { op: "combine_equations", label: "Add the multiple", params: { equation: numbered.slice(0, 2).join("; "), multiply: combine.replace(MINUS, "-"), pick: /coefficient of ([a-z])/.exec(low)?.[1] ?? "" } }));

  const system = /system is (.+?=.+?) and (.+?=[^.]+)\. What is ([a-z])\?/.exec(text);
  if (system) out.push(single(system[3], { op: "solve_system", label: `Find ${system[3]}`, params: { equation: `${system[1]}; ${system[2]}`, pick: system[3] } }));

  // Two plans, each a fee and a rate: when do they cost the same?
  const plans = [...text.matchAll(/\$(\d+(?:\.\d+)?) plus \$(\d+(?:\.\d+)?) per \w+/g)];
  if (plans.length === 2 && /cost the same/.test(low)) out.push(single("when they cost the same", { op: "solve_linear", label: "Set the two costs equal", params: { equation: `${plans[0][2]}x + ${plans[0][1]} = ${plans[1][2]}x + ${plans[1][1]}` } }));
  const fee = /\$(\d+(?:\.\d+)?) [a-z ]*fee plus \$(\d+(?:\.\d+)?) per \w+.*?\$(\d+(?:\.\d+)?) in all/.exec(text);
  if (fee) out.push(single("how many", { op: "solve_linear", label: "Take off the fee, then share", params: { equation: `${fee[2]}x + ${fee[1]} = ${fee[3]}` } }));

  // Two costs for two amounts: the rate, or the fee that's there before anything.
  const costs = lines.map((l) => /^(\d+(?:\.\d+)?) \w+: \$(\d+(?:\.\d+)?)$/.exec(l));
  if (costs.length === 2 && costs[0] && costs[1]) {
    const find = /fixed fee|charge for 0/.test(low) ? "start" : "slope";
    out.push(single(find === "start" ? "the fixed fee" : "the rate", { op: "slope", label: find === "start" ? "The cost before anything" : "How much more for each one", nums: [["x1", "first amount", costs[0][1]], ["y1", "first cost", costs[0][2]], ["x2", "second amount", costs[1][1]], ["y2", "second cost", costs[1][2]]], params: { find } }));
  }

  // A rule and a value: "cost = 13n + 40 … when n = 11", "V = 640(0.85)^t … at t = 0".
  const rule = [...lines, ...text.split(/(?<=[.;,])\s/)].map((l) => /^(?:.*?\b)?(?:[A-Za-zŷ]+(?:\([a-z]\))?) = (.+)$/.exec(strip(l))?.[1]).find((e) => e && isExpr(e) && /[a-z]/.test(e) && !/[a-z]{2}/.test(e));
  const when = new RegExp(`\\b(?:when|at) ([a-z]) = (${NUM})`).exec(text) ?? (/\bis 0\?|studied 0 /.test(text) ? ["", /[a-z]/.exec(rule ?? "")?.[0] ?? "x", "0"] : null);
  if (rule && when) out.push(single(`the value when ${when[1]} = ${when[2]}`, { op: "evaluate_at", label: `Put ${when[2]} in for ${when[1]}`, params: { expr: rule, at: `${when[1]} = ${when[2]}` } }));
  const reach = new RegExp(`y = (${EXPR})\\..*?\\by = (${NUM})`).exec(text);
  if (reach && isExpr(reach[1])) out.push(single("x", { op: "solve_linear", label: "Find x", params: { equation: `${strip(reach[1])} = ${reach[2]}` } }));
  const growth = /\((\d+(?:\.\d+)?)\)\^t/.exec(text)?.[1];
  if (growth && /by what percent/.test(low)) out.push(single("the percent each time", { op: "growth", label: "What the multiplier means", nums: [["rate", "multiplies by", growth]], params: { find: "percent" } }));

  // Before a raise, a discount or a markup.
  const percent = /(\d+(?:\.\d+)?)%/.exec(text)?.[1];
  const [price] = money(text);
  if (percent && price && /\bafter\b/.test(low) && /original|before/.test(low))
    out.push(single("the amount before", { op: "before_change", label: "Before the change", nums: [["after", "after the change", price, "$"], ["percent", "the change", percent, "%"]], params: { change: /raise|tax|markup|increase/.test(low) ? "up" : "down" } }));
  const margin = /margin of error of ±(\d+(?:\.\d+)?)/.exec(text)?.[1];
  if (margin && percent && /how many percentage points wide/.test(low)) out.push(single("how wide it is", { op: "margin", label: "Give and take", nums: [["estimate", "the poll", percent, "%"], ["give", "margin of error", margin, "%"]], params: { find: "width" } }));

  // Groups that fill up one after another.
  const [all, group] = lines.map((l) => /^[^:]+: (\d+)$/.exec(l)?.[1]);
  if (all && group && /last (?:bus|van|boat|car|box|table|group|row)/.test(low)) out.push(single("how many in the last one", { op: "left_over", label: "Fill them up and see what's left", nums: [["total", lines[0].split(":")[0].toLowerCase(), all], ["group", lines[1].split(":")[0].toLowerCase(), group]], params: { find: "last" } }));
  // Two groups that overlap.
  const [inA, inB, both] = [/\(A\): (\d+)/, /\(B\): (\d+)/, /both: (\d+)/i].map((r) => r.exec(card)?.[1]);
  if (inA && inB && both) {
    const find = /\bbut not\b/.test(low) ? "only first" : /\bor\b/.test(low) ? "either" : "";
    if (find) out.push(single("how many", { op: "two_groups", label: "Count nobody twice", nums: [["first", "in the first", inA], ["second", "in the second", inB], ["both", "in both", both]], params: { find } }));
    else if (/percent/.test(low)) out.push(single("the percent", { op: "as_percent", label: "Out of the first group only", nums: [["part", "in both", both], ["whole", "in the first", inA]] }));
  }
  const odds = /P\(A\) = (\d+)%, P\(B\) = (\d+)%, and P\(A and B\) = (\d+)%/.exec(text);
  if (odds) out.push(single("whether one changes the other", { op: "independent", label: "Compare with the two multiplied", nums: [["first", "chance of A", odds[1], "%"], ["second", "chance of B", odds[2], "%"], ["both", "chance of both", odds[3], "%"]] }));

  // Triangles of the same shape.
  const side = (name: string) => new RegExp(`\\b${name} = (\\d+(?:\\.\\d+)?)`).exec(text)?.[1];
  if (/is similar to/.test(low)) {
    const [ab, bc, de] = ["AB", "BC", "DE"].map(side);
    if (ab && de && /scale factor/.test(low)) out.push(single("the scale factor", { op: "scale_factor", label: "What each side multiplied by", nums: [["before", "AB", ab], ["after", "DE", de]] }));
    else if (ab && bc && de) out.push(single("the matching side", { op: "scale", label: "Every side grows by the same factor", nums: [["amount", "BC", bc], ["from_count", "AB", ab], ["to_count", "DE", de]] }));
  }

  // Numbers: factors, roots, powers.
  const pairs = /how many factor pairs does (\d+)/.exec(low)?.[1];
  if (pairs) out.push(single("the factor pairs", { op: "factors", label: "Every pair that makes it", nums: [["number", "the number", pairs]] }));
  const root = /√(\d+(?:\.\d+)?)[^.]*nearest (whole number|tenth|hundredth)/.exec(text);
  if (root) out.push(single("the square root", { op: "root", label: "The side of a square this big", nums: [["number", "the number", root[1]]], params: { place: root[2] } }));
  const cube = /∛(\d+)/.exec(text)?.[1];
  if (cube) out.push(single("the cube root", { op: "root", label: "The edge of a cube this big", nums: [["number", "the number", cube]], params: { degree: "cube" } }));
  const tile = /square \w+ has an area of (\d+(?:\.\d+)?) square (\w+)/.exec(card);
  if (tile) out.push(single("the side", { op: "root", label: "The side of a square this big", nums: [["number", "area", tile[1]]] }));
  const squared = /^([a-z]² = \d+) and [a-z] is positive/.exec(text)?.[1];
  if (squared) out.push(single("the number", { op: "solve_quadratic", label: "What squares to it", params: { equation: squared, pick: "positive" } }));
  const powers = new RegExp(`\\((\\d+)([⁻${POWER}]+)\\)([⁻${POWER}]+) as a single power`).exec(text);
  if (powers) out.push(single("the exponent", { op: "power_rule", label: "A power of a power", nums: [["first", "inside exponent", raised(powers[2])], ["second", "outside exponent", raised(powers[3])]], params: { rule: "power" } }));

  // Someone's working, line by line.
  if (/first mistake/.test(low) && lines.length > 1) {
    const expr = /work for (.+?) is shown|evaluated (.+?)\. In/.exec(text);
    out.push(single("the first wrong line", { op: "check_steps", label: "Work each line out", params: { lines: lines.join("; "), ...(expr ? { expr: expr[1] ?? expr[2] } : {}) } }));
  }
  const choices = choicesOf(q);
  if (choices.length > 1) out.push(...fromChoices(text, low, choices));
  return given(out);
}

/** Questions with a list to choose from, when one method settles which. */
function fromChoices(text: string, low: string, choices: string[]): (Setup | null)[] {
  const out: (Setup | null)[] = [];
  const number = (t: string) => new RegExp(`^${NUM}$`).test(t);
  if (/greatest|\bleast\b/.test(low) && choices.every(number)) out.push(single("which one", { op: "compare", label: "In order", nums: choices.map((c, i) => ["parts", `choice ${i + 1}`, c] as const) }));
  const about = /(?:estimate of|closest to) (.+?)\? /.exec(text)?.[1];
  if (about && isExpr(about) && !/[a-z]/.test(about)) out.push(single("an estimate", { op: "estimate", label: "With easy numbers nearby", params: { expr: about } }));
  const factored = /equivalent to (.+?)\? /.exec(text)?.[1];
  if (factored && isExpr(factored)) out.push(single("the factored form", { op: "factor", label: "Take out what they share", params: { expr: factored } }));
  // Points to try in rules that are written out.
  if (/ordered pair/.test(low) && choices.every((c) => /^\([^()]+,[^()]+\)$/.test(c))) {
    const rules = [...text.split(/\?/)[0].matchAll(/([−\dxy²()+ .-]+[<>≤≥=][−\dxy²()+ .-]+)(?= and |,|\.|$)/g)].map((m) => strip(m[1]));
    if (rules.length) out.push(single("the pair that fits", { op: "check_rules", label: "Try each pair", params: { rules: rules.join("; "), options: choices.join("; ") } }));
  }
  const adds = [...text.matchAll(/\b[fg]\(t\) = ([^;]+);/g)].map((m) => m[1]);
  if (adds.length === 2 && /h\(t\) = f\(t\) \+ g\(t\)/.test(text)) out.push(single("the rule for h", { op: "simplify", label: "Add the two rules", params: { expr: adds.map((a) => `(${a})`).join(" + ") } }));
  return out;
}
