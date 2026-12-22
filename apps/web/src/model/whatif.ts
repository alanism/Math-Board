// Original and Trying. The problem's words give some numbers: those are the original. Pushing
// one on the board tries a what-if. Both stay on screen with their names, the words that gave
// each number can be found again, one action goes back, and a comparison worth keeping is kept
// with the user's reason.
import type { EngineRequest } from "../engine/protocol";
import { sameNumber, toRequest } from "./plan";
import { newId } from "./templates";
import type { KeptComparison, Known, PlanStep, Problem } from "./types";

/** A known whose number on the board isn't the one the problem gives: a what-if being tried. */
export function isTrial(k: Known): boolean {
  const o = k.original?.trim() ?? "";
  const v = k.value.trim();
  if (!o || !v || o === v) return false;
  return sameNumber(v, o) !== true; // 4.0 m is 4 m: not a what-if
}

export const trials = (knowns: Known[]): Known[] => knowns.filter(isTrial);

/** Every known (or just one) back to the number the problem gives. */
export function backToOriginal(knowns: Known[], only?: string): Known[] {
  return knowns.map((k) =>
    k.original !== undefined && k.value !== k.original && (only === undefined || k.id === only) ? { ...k, value: k.original } : k,
  );
}

/** Boards from before originals were kept: the numbers on them are what the problem gives. */
export function withOriginals(knowns: Known[]): Known[] {
  return knowns.map((k) => (k.original === undefined ? { ...k, original: k.value } : k));
}

/** An amount the way people write it: $1,500, 10%, 3.6 m. */
export function amountText(value: string, unit: string): string {
  const v = value.trim().replace(/^(-?)(\d{4,})/, (_, sign: string, d: string) => sign + d.replace(/\B(?=(\d{3})+(?!\d))/g, ","));
  const u = unit.trim();
  if (!v) return "blank";
  if (u === "$") return v.startsWith("-") ? `-$${v.slice(1)}` : `$${v}`;
  if (u === "%") return `${v}%`;
  return u ? `${v} ${u}` : v;
}

// ---- where the words give a number ----------------------------------------------

export interface Span {
  start: number;
  end: number;
}

const ALNUM = /[\p{L}\p{N}]/u;
const NUMBER = /\d+(?:,\d{3})*(?:\.\d+)?/g;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A match stands on its own: "5 m" isn't the end of "2.5 m", "30" isn't the start of "300". */
function standsAlone(text: string, start: number, end: number): boolean {
  const first = text[start] ?? "";
  const last = text[end - 1] ?? "";
  const before = text[start - 1] ?? "";
  const after = text[end] ?? "";
  if (ALNUM.test(first) && ALNUM.test(before)) return false;
  if (/\d/.test(first) && /[.,]/.test(before) && /\d/.test(text[start - 2] ?? "")) return false;
  if (ALNUM.test(last) && ALNUM.test(after)) return false;
  if (/\d/.test(last) && /[.,]/.test(after) && /\d/.test(text[end + 1] ?? "")) return false;
  return true;
}

function findPhrase(text: string, phrase: string): Span | null {
  const words = phrase.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return null;
  for (const m of text.matchAll(new RegExp(words.map(escape).join("\\s+"), "giu"))) {
    const start = m.index ?? 0;
    const end = start + m[0].length;
    if (standsAlone(text, start, end)) return { start, end };
  }
  return null;
}

/** Every place the number itself appears, with a $ in front or its unit after it. */
function numberSpans(text: string, value: string, unit: string): Span[] {
  const out: Span[] = [];
  const u = unit.trim();
  for (const m of text.matchAll(NUMBER)) {
    let start = m.index ?? 0;
    let end = start + m[0].length;
    if (!standsAlone(text, start, end) || sameNumber(m[0], value) !== true) continue;
    if (text[start - 1] === "$") start -= 1;
    if (u && u !== "$") {
      const tail = new RegExp(`^\\s?${escape(u)}(?![\\p{L}])`, "iu").exec(text.slice(end));
      if (tail) end += tail[0].length;
    }
    out.push({ start, end });
  }
  return out;
}

/** Where the problem's words give this known: the words it was read from, or failing that the
 *  one place its number appears. Two places with the same number and no words to tell them
 *  apart: no guess, so a number is never traced to the wrong words. */
export function locate(issue: string, k: Known): Span | null {
  if (k.source) {
    const s = findPhrase(issue, k.source);
    if (s) return s;
  }
  const v = (k.original ?? k.value).trim();
  if (!v) return null;
  const spans = numberSpans(issue, v, k.unit);
  return spans.length === 1 ? spans[0] : null;
}

/** The number written inside `text` between `from` and `to` that equals `value`. */
function numberIn(text: string, from: number, to: number, value: string): Span | null {
  for (const m of text.slice(from, to).matchAll(NUMBER)) {
    const start = from + (m.index ?? 0);
    const end = start + m[0].length;
    if (standsAlone(text, start, end) && sameNumber(m[0], value) === true) return { start, end };
  }
  return null;
}

const written = (value: string, like: string) =>
  like.includes(",") ? value.trim().replace(/^(-?)(\d{4,})/, (_, s: string, d: string) => s + d.replace(/\B(?=(\d{3})+(?!\d))/g, ",")) : value.trim();

/** The numbers being tried become the original (all of them, or one). Where the words give a
 *  number, the words are rewritten to say the new one, so the words and the board agree again. */
export function makeOriginal(p: Pick<Problem, "issue" | "knowns">, only?: string): { issue: string; knowns: Known[] } {
  let issue = p.issue;
  const knowns = p.knowns.map((k) => {
    if (!isTrial(k) || (only !== undefined && k.id !== only)) return k;
    const next: Known = { ...k, original: k.value };
    const span = locate(issue, k);
    const num = span && numberIn(issue, span.start, span.end, k.original!);
    if (num) {
      const old = issue.slice(num.start, num.end);
      issue = issue.slice(0, num.start) + written(k.value, old) + issue.slice(num.end);
      if (k.source) {
        const inSource = numberIn(k.source, 0, k.source.length, k.original!);
        if (inSource) next.source = k.source.slice(0, inSource.start) + written(k.value, old) + k.source.slice(inSource.end);
      }
    }
    return next;
  });
  return { issue, knowns };
}

// ---- comparisons worth keeping ----------------------------------------------------

/** The board as it's being tried, to keep beside the original with a reason. */
export function keepComparison(p: Pick<Problem, "knowns" | "steps">, note = ""): KeptComparison {
  return {
    id: newId("c"),
    at: Date.now(),
    note,
    knowns: p.knowns.map((k) => ({ ...k })),
    steps: p.steps.map((s) => ({ ...s, inputs: { ...s.inputs }, params: s.params && { ...s.params } })),
  };
}

/** The same what-if is already kept: every number the same, on the same plan. */
export function alreadyKept(p: Pick<Problem, "knowns" | "steps" | "kept">): boolean {
  const key = (ks: Known[], st: PlanStep[]) => JSON.stringify([ks.map((k) => [k.id, k.value.trim(), (k.original ?? "").trim()]), st]);
  const now = key(p.knowns, p.steps);
  return (p.kept ?? []).some((c) => key(c.knowns, c.steps) === now);
}

/** Put a kept what-if back on the board, for the knowns that are still there. */
export function tryAgain(knowns: Known[], c: KeptComparison): Known[] {
  const kept = new Map(c.knowns.map((k) => [k.id, k.value]));
  return knowns.map((k) => (kept.has(k.id) ? { ...k, value: kept.get(k.id)! } : k));
}

/** An engine request for numbers other than the ones on screen: the original, or a kept what-if. */
export function requestFor(id: string, tag: string, knowns: Known[], steps: PlanStep[]): EngineRequest {
  return { ...toRequest({ id, rev: 0, knowns, steps } as unknown as Problem), rev: `${id}:${tag}` };
}

const MAX_KEPT = 50;

/** Kept comparisons from a file: only well-formed ones, cut to size. */
export function sanitizeKept(raw: unknown): KeptComparison[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
  const out = raw
    .filter((c) => c && typeof c === "object" && Array.isArray(c.knowns) && Array.isArray(c.steps) && c.knowns.length <= 32 && c.steps.length <= 12)
    .slice(0, MAX_KEPT)
    .map((c): KeptComparison => ({
      id: str(c.id, 40) || newId("c"),
      at: Number(c.at) || Date.now(),
      note: str(c.note, 2000),
      knowns: (c.knowns as Known[])
        .filter((k) => k && typeof k.id === "string" && typeof k.value === "string")
        .map((k) => ({
          id: k.id.slice(0, 40),
          label: str(k.label, 80),
          value: k.value.slice(0, 40),
          unit: str(k.unit, 24),
          original: typeof k.original === "string" ? k.original.slice(0, 40) : undefined,
        })),
      steps: c.steps as PlanStep[],
    }));
  return out.length ? out : undefined;
}
