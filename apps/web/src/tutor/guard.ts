// The number guard: every number in a tutor reply must be one the user gave or the engine
// calculated. Anything else is hidden, and in hint mode the final answer is hidden too.
import { sameNumber } from "../model/plan";

const NUMBER = /(?<![\w.])[-−]?\d[\d,]*(?:\.\d+)?(?:\/\d+)?(?:\s\d+\/\d+)?%?/g;

export interface GuardResult {
  text: string;
  hidden: string[]; // numbers that were masked
  leakedAnswer: boolean;
}

export function numbersIn(text: string): string[] {
  return [...text.matchAll(NUMBER)].map((m) => m[0]);
}

function clean(n: string): string {
  return n.replace(/^−/, "-").replace(/%$/, "").replace(/,/g, "").trim();
}

/** Collect every number appearing in trusted text (user input, engine output). */
export function allowedFrom(...sources: string[]): string[] {
  const out = new Set<string>();
  // "Four of us" gives 4 just as "4 of us" does: number words in what the user wrote count too.
  for (const s of sources)
    for (const n of new Set([...numbersIn(s), ...numbersIn(wordsToDigits(s))])) {
      out.add(clean(n));
      out.add(clean(n).replace(/^-/, "")); // "fell by 20%" is the engine's -20, said in words
    }
  return [...out];
}

/** Whole numbers up to `smallMax` pass: "step 2" always (3), and in hints and framing the
 *  tiny made-up cases a tutor uses to teach ("try 4 loaves first", 12).
 *  Numbers written as words ("four hundred sixty grams") get the same check: if the word
 *  form hides a number the digits pass didn't, the reply is shown with digits, masked. */
export function guard(reply: string, allowed: string[], forbiddenAnswer?: string | string[], smallMax = 3): GuardResult {
  const digits = guardDigits(reply, allowed, forbiddenAnswer, smallMax);
  const spoken = wordsToDigits(reply);
  if (spoken === reply) return digits;
  const words = guardDigits(spoken, allowed, forbiddenAnswer, smallMax);
  return words.hidden.length > digits.hidden.length || (words.leakedAnswer && !digits.leakedAnswer) ? words : digits;
}

function guardDigits(reply: string, allowed: string[], forbiddenAnswer: string | string[] | undefined, smallMax: number): GuardResult {
  const forbidden = typeof forbiddenAnswer === "string" ? [forbiddenAnswer] : forbiddenAnswer ?? [];
  const small = (n: string) => /^\d+$/.test(n) && Number(n) <= smallMax;
  const hidden: string[] = [];
  let leakedAnswer = false;
  const text = reply.replace(NUMBER, (raw, offset: number, whole: string) => {
    // "4) Real-life twin:" or "2. Next": a list marker at the start of a line isn't a claim
    if (/^\d{1,2}$/.test(raw) && /(^|\n)[ \t]*$/.test(whole.slice(0, offset)) && /^[.)][ \t]/.test(whole.slice(offset + raw.length))) return raw;
    const n = clean(raw).replace(/^\$/, "");
    if (forbidden.some((f) => sameNumber(n, f) === true)) {
      leakedAnswer = true;
      hidden.push(raw);
      return "▢";
    }
    // everyday constants are facts, not results: "percent means out of 100", "60 minutes"
    if (small(n) || allowed.some((a) => sameNumber(n, a) === true) || CONSTANTS.includes(n)) return raw;
    hidden.push(raw);
    return "▢";
  });
  return { text, hidden, leakedAnswer };
}

/** The numbers a hint must not give away. An answer like "10x + 14" hides its 10 and 14, except
 *  numbers the user already has and the tiny ones that ordinary sentences need ("two numbers"). */
export function answerNumbers(answer: string, given: string[]): string[] {
  if (sameNumber(answer, answer) === true) return [answer];
  return numbersIn(answer).map(clean).filter((n) => !["0", "1", "2"].includes(n) && !given.some((g) => sameNumber(n, g) === true));
}

/** The settings that carry numbers of the problem's own. */
const WITH_NUMBERS = ["expr", "equation", "at", "sum", "move"];

/** Every number a calculate request feeds the engine: the knowns' values and the numbers written
 *  inside an expression, equation or move. All of them must be grounded for the result to count. */
export function requestNumbers(req: { knowns: Record<string, { value: string }>; steps: { params?: Record<string, string> }[] }): string[] {
  const inText = req.steps.flatMap((st) => WITH_NUMBERS.map((name) => st.params?.[name] ?? "")).flatMap(numbersIn);
  return [...Object.values(req.knowns).map((k) => k.value), ...inText];
}

/** Everyday constants a calculation may use without the user saying them. */
const CONSTANTS = ["7", "12", "24", "52", "60", "100", "365", "1000"];

/** The inputs of a tool call that are neither the user's numbers, earlier engine results,
 *  small counts, nor everyday constants. A result built on any of them proves nothing, so
 *  it must not make its numbers "checked". (Red team, 30 Nov 2026: a model could call
 *  calculate with knowns it made up and so launder any number past the guard.) */
export function ungrounded(values: string[], allowed: string[], smallMax = 12): string[] {
  return values.filter((v) => {
    const n = clean(v).replace(/^\$/, "");
    if (/^\d+$/.test(n) && Number(n) <= smallMax) return false;
    return ![...allowed, ...CONSTANTS].some((a) => sameNumber(n, a) === true);
  });
}

// ---- spoken numbers ----------------------------------------------------------------
// The voice tutor says "eight cans", not "8 cans". Turn number words into digits so the
// same check applies to what is heard.
const UNITS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
};
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const WORD = Object.keys(UNITS).concat(Object.keys(TENS), ["hundred", "thousand"]).join("|");
const RUN = new RegExp(`\\b(?:${WORD})(?:[\\s-]+(?:and[\\s-]+)?(?:${WORD}))*\\b`, "gi");

function parseRun(run: string): number | null {
  let total = 0;
  let current = 0;
  for (const w of run.toLowerCase().split(/[\s-]+/).filter((x) => x && x !== "and")) {
    if (w in UNITS) current += UNITS[w];
    else if (w in TENS) current += TENS[w];
    else if (w === "hundred") current = (current || 1) * 100;
    else if (w === "thousand") {
      total += (current || 1) * 1000;
      current = 0;
    } else return null;
  }
  return total + current;
}

const DIGIT_WORDS: Record<string, string> = { zero: "0", oh: "0", one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9" };

export function wordsToDigits(text: string): string {
  // After "point", digits are said one at a time: "point zero eight" is .08, not .8.
  const pre = text.replace(/\bpoint((?:[\s-]+(?:zero|oh|one|two|three|four|five|six|seven|eight|nine)\b)+)/gi, (_, ds: string) =>
    "point " + ds.trim().split(/[\s-]+/).map((w) => DIGIT_WORDS[w.toLowerCase()]).join(""),
  );
  let out = pre.replace(RUN, (run, offset: number, whole: string) => {
    // "high-five", "five-star", "one-on-one": a number word glued to an ordinary word isn't a number
    if (/[A-Za-z]-$/.test(whole.slice(0, offset)) || /^-[A-Za-z]/.test(whole.slice(offset + run.length))) return run;
    const n = parseRun(run);
    return n === null ? run : String(n);
  });
  // "7 dollars and 50 cents" → "$7.50"
  out = out.replace(/\b(\d+) dollars?(?:,? and (\d{1,2}) cents?)?/gi, (_, d: string, c?: string) => `$${d}${c ? "." + c.padStart(2, "0") : ""}`);
  // "10 point 0 8" → "10.08" (digits said one by one after "point")
  out = out.replace(/\b(\d+) point (\d+)\b/gi, (_, w: string, f: string) => `${w}.${f}`);
  return out;
}
