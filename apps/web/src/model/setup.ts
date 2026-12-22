// Set a missed test question up on the board without a companion, when its own words or picture
// say exactly what to work out: "Compute 84.5 + 17.25", "63 = ? + 48", a circle with its radius.
// These are only proposals. The engine works each one out, and it's used only when the engine's
// answer is the test's answer; anything less sure is left for the user or the companion.
import type { EngineRequest, EngineResponse } from "../engine/protocol";
import { agrees } from "./results";
import { fromPicture } from "./setupPicture";
import { fromWords } from "./setupWords";
import { toRequest } from "./plan";
import type { FromTest, Known, PlanStep, Problem } from "./types";

export type Setup = Pick<Problem, "knowns" | "want" | "steps">;

const one = (op: PlanStep["op"], label: string, want: string, params: Record<string, string>, knowns: Known[] = []): Setup => ({
  want,
  knowns,
  steps: [{ id: "answer", op, label, inputs: Object.fromEntries(knowns.map((k) => [k.id, k.id])), params }],
});

// A run of numbers and signs, with "?" for a missing number.
const MATH = /[\d?(\[√−-][\d\s?.,()[\]+−×÷*/^√=⁰¹²³⁴⁵⁶⁷⁸⁹⁻-]*/g;
const tidy = (t: string) => t.trim().replace(/[.,]+$/, "").trim();
const hasSign = (t: string) => /[\d)\]⁰-⁹]\s*[+−×÷*/^-]\s*[([√−\-\d]|√/.test(t);

/** "17 + 26 = 31 + ?" or "2/5 + 1/5 = ?": something to add up, or a missing number to find. */
function fromMath(raw: string): Setup | null {
  let t = tidy(raw).replace(/^\?\s+(?=[\d?(√−-])/, ""); // the end of the sentence before
  if ((t.match(/\?/g)?.length ?? 0) > 1 && /[\d)?]\?$/.test(t)) t = t.slice(0, -1); // the question's own "?"
  const sides = t.split("=").map((s) => s.trim());
  if (sides.length === 1) return !t.includes("?") && hasSign(t) ? one("arithmetic", "Work it out", "the value", { expr: t }) : null;
  if (sides.length !== 2 || !t.includes("?")) return null;
  for (const [a, b] of [sides, [...sides].reverse()]) if (b === "?" && !a.includes("?")) return hasSign(a) ? one("arithmetic", "Work it out", "the value", { expr: a }) : null;
  return one("solve_linear", "Find the missing number", "the missing number", { equation: t.replace(/\?/g, "x") });
}

const FORMULA = "[\\d\\sa-z.()+−×÷*/^²³-]+";

export function proposals(q: FromTest): Setup[] {
  const out: (Setup | null)[] = [];
  const text = q.question;

  // "Compute …", "Evaluate …", "What is 3/4 ÷ 1/2?"
  const asked = /\b(?:compute|evaluate|what is|calculate|find)\s+(.+?)(?:\?|\.(?=\s|$)|$)/i.exec(text);
  if (asked && new RegExp(`^${MATH.source}$`).test(asked[1])) out.push(fromMath(asked[1]));

  // "Solve for x: 3x + 1 = 10", "x + 58 = 91. What is x?"
  const eq = new RegExp(`(?:^|[:.]\\s+)(${FORMULA}=${FORMULA})(?=[?]|\\s|$)`).exec(text);
  const letter = /(?:solve for|what is) ([a-z])\b/i.exec(text)?.[1];
  if (eq && letter && /[a-z]/.test(eq[1])) {
    const equation = tidy(eq[1]);
    const letters = new Set(equation.match(/[a-z]/g));
    if (letters.size === 1 && letters.has(letter)) out.push(one("solve_linear", `Solve for ${letter}`, letter, { equation }), one("solve_quadratic", `Solve for ${letter}`, letter, { equation }));
  }

  // "f(x) = x² + 46. What is f(12)?", "y = 14x + 33 … when x = 21"
  const rule = new RegExp(`(?:\\b[a-z]\\(([a-z])\\)|\\by) = (${FORMULA}?)(?=[.;,]?(?:\\s[A-Z]|$))`).exec(text);
  const at = /\bwhen ([a-z]) = (−?[\d./]+)|\bis [a-z]\((−?[\d./]+)\)/.exec(text);
  if (rule && at) {
    const v = at[1] ?? rule[1] ?? "x";
    const n = tidy(at[2] ?? at[3]);
    out.push(one("evaluate_at", `Put ${n} in for ${v}`, `the value when ${v} = ${n}`, { expr: tidy(rule[2]), at: `${v} = ${n}` }));
  }

  // A missing number written into the question, or into its picture.
  for (const m of text.matchAll(MATH)) if (m[0].includes("=")) out.push(fromMath(m[0]));
  const par = q.picture?.params ?? {};
  // One line of working on its own: several would be a list of choices.
  const lines = [par.labels, par.lines, par.items].flat().filter((l) => typeof l === "string").join("\n").replace(/\n\+/g, " +").split("\n");
  const working = lines.filter((l) => new RegExp(`^${MATH.source}$`).test(l) && hasSign(l));
  if (working.length === 1) out.push(fromMath(working[0]));

  out.push(...shapes(q, par), ...fromPicture(q), ...fromWords(q));
  const seen = new Set<string>();
  return out.filter((s): s is Setup => {
    const key = JSON.stringify(s);
    return !!s && !seen.has(key) && !!seen.add(key);
  });
}

/** A figure whose sizes are all given, and one thing asked about it. */
function shapes(q: FromTest, par: Record<string, unknown>): Setup[] {
  const d = (par.dims && typeof par.dims === "object" ? par.dims : par) as Record<string, unknown>;
  const unit = typeof par.unit === "string" ? par.unit : q.picture?.kind.endsWith("_v1") && !par.kind ? "cm" : "";
  const n = (id: string, label: string): Known | null => {
    const v = d[id];
    return typeof v === "number" && Number.isFinite(v) && v > 0 ? { id, label, value: String(v), original: String(v), unit, hint: "from the picture" } : null;
  };
  const all = (...ks: (Known | null)[]): Known[] | null => (ks.every(Boolean) ? (ks as Known[]) : null);
  const text = q.question.toLowerCase();
  const pi = /(?:pi|π)\s*[=≈]\s*(\d+(?:\.\d+)?)/.exec(text)?.[1] ?? (/3\.14\b/.test(text) ? "3.14" : "");
  const round: Record<string, string> = pi ? { pi } : {};
  const volume = text.includes("volume");
  const surface = text.includes("surface");
  const area = text.includes("area") && !surface;
  const solid = [par.solid, par.shape].find((s) => typeof s === "string");
  const [r, h] = [n("radius", "radius"), n("height", "height")];
  const out: Setup[] = [];

  if (volume && solid === "sphere" && r) out.push(one("sphere", "Volume of the sphere", "the volume", round, [r]));
  if (volume && (solid === "cylinder" || solid === "cone") && r && h) out.push(one("round_solid", `Volume of the ${solid}`, "the volume", { shape: solid, ...round }, [r, h]));
  if (!solid && r && !h) {
    if (area) out.push(one("circle", "Area of the circle", "the area", { find: "area", ...round }, [r]));
    if (text.includes("circumference") || text.includes("around")) out.push(one("circle", "Distance around the circle", "the circumference", { find: "around", ...round }, [r]));
  }
  const lwh = all(n("length", "length"), n("width", "width"), h);
  if (lwh && (volume || surface) && (!solid || solid === "rect_prism") && !Array.isArray(par.prisms)) out.push(one("box", volume ? "Volume of the box" : "Surface area of the box", volume ? "the volume" : "the surface area", { find: volume ? "volume" : "surface" }, lwh));
  const base = n("base", "base");
  if (area && base && h && (!solid || solid === "triangle")) out.push(one("triangle_area", "Area of the triangle", "the area", {}, [base, h]));
  if (area && base && h && solid === "parallelogram") out.push({ ...one("rectangle_area", "Area of the parallelogram, slid into a rectangle", "the area", {}, [base, h]), steps: [{ id: "answer", op: "rectangle_area", label: "Area of the parallelogram, slid into a rectangle", inputs: { length: "base", width: "height" }, params: {} }] });
  const [l, w] = [n("length", "length"), n("width", "width")];
  if (area && l && w && !h && !solid) out.push(one("rectangle_area", "Area of the rectangle", "the area", {}, [l, w]));
  return out;
}

/** The first proposal the engine agrees with the test on, or null. */
export async function setUp(q: FromTest, evaluate: (r: EngineRequest) => Promise<EngineResponse>): Promise<Setup | null> {
  for (const s of proposals(q)) {
    const r = await evaluate(toRequest({ ...s, id: "setup", rev: 0 } as Problem));
    if (!r.ok) continue;
    // These answer with the number of a choice, so the number itself is what has to match.
    const byNumber = ["check_rules", "check_steps"].includes(s.steps[s.steps.length - 1].op);
    if (byNumber ? r.answer.value === q.correct.trim() : agrees(r.answer.value, q)) return s;
  }
  return null;
}
