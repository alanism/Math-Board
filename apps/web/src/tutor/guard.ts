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
