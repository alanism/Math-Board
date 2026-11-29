// The number guard: every number in a tutor reply must be one the user gave or the engine
// calculated. Anything else is hidden, and in hint mode the final answer is hidden too.
import { sameNumber } from "../model/plan";

const NUMBER = /(?<![\w.])-?\d[\d,]*(?:\.\d+)?(?:\/\d+)?(?:\s\d+\/\d+)?%?/g;

export interface GuardResult {
  text: string;
  hidden: string[]; // numbers that were masked
  leakedAnswer: boolean;
}

function numbersIn(text: string): string[] {
  return [...text.matchAll(NUMBER)].map((m) => m[0]);
}

function clean(n: string): string {
  return n.replace(/%$/, "").replace(/,/g, "").trim();
}

/** Collect every number appearing in trusted text (user input, engine output). */
export function allowedFrom(...sources: string[]): string[] {
  const out = new Set<string>();
  for (const s of sources) for (const n of numbersIn(s)) out.add(clean(n));
  return [...out];
}

const small = (n: string) => /^\d+$/.test(n) && Number(n) <= 3; // "step 2", "3 steps": too small to mislead

export function guard(reply: string, allowed: string[], forbiddenAnswer?: string): GuardResult {
  const hidden: string[] = [];
  let leakedAnswer = false;
  const text = reply.replace(NUMBER, (raw) => {
    const n = clean(raw);
    if (forbiddenAnswer && sameNumber(n, forbiddenAnswer) === true) {
      leakedAnswer = true;
      hidden.push(raw);
      return "▢";
    }
    if (small(n) || allowed.some((a) => sameNumber(n, a) === true)) return raw;
    hidden.push(raw);
    return "▢";
  });
  return { text, hidden, leakedAnswer };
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

export function wordsToDigits(text: string): string {
  return text.replace(RUN, (run) => {
    const n = parseRun(run);
    return n === null ? run : String(n);
  });
}
