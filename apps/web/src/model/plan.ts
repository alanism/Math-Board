// Pure functions that turn a problem into an engine request and decide which result is current.
import { isPartial, type EngineRequest, type EngineResponse, type StepIn, type Worked } from "../engine/protocol";
import type { Problem, ProblemState } from "./types";

export function revKey(p: Problem): string {
  return `${p.id}:${p.rev}`;
}

export function toRequest(p: Problem): EngineRequest {
  // A known nobody has filled in yet only matters if a step uses it; otherwise it would
  // block the whole calculation for information the plan doesn't need.
  const used = new Set(p.steps.flatMap((s) => Object.values(s.inputs).flat()));
  const knowns: EngineRequest["knowns"] = {};
  for (const k of p.knowns) {
    if (!k.value.trim() && !used.has(k.id)) continue;
    knowns[k.id] = { value: k.value, unit: k.unit, label: k.label };
  }
  const ref = (id: string) => `#${id}`;
  const steps: StepIn[] = p.steps.map((s) => ({
    id: s.id,
    op: s.op,
    label: s.label,
    inputs: Object.fromEntries(
      Object.entries(s.inputs).map(([role, v]) => [role, Array.isArray(v) ? v.map(ref) : ref(v)]),
    ),
    params: s.params,
  }));
  return { v: 1, rev: revKey(p), knowns, steps };
}

/** Any edit to an input bumps the revision; the old result immediately stops counting as verified. */
export function edit(p: Problem, change: Partial<Problem>): Problem {
  return { ...p, ...change, rev: p.rev + 1, updatedAt: Date.now() };
}

/** Apply a response only if it was computed for the inputs that are on screen now. A result for
 *  an earlier revision (while someone drags a number, the engine is always a step behind) is
 *  kept as the latest picture to show, but never counts as checked: stateOf compares revisions.
 *  A partial result (some numbers still blank) is kept like a whole one: it is what can be drawn. */
export function applyResponse(p: Problem, response: EngineResponse): Problem {
  const drawable = response.ok || isPartial(response);
  if (response.rev !== revKey(p)) {
    const rev = revOf(response.rev, p.id);
    const newer = drawable && rev !== null && rev < p.rev && rev > (p.result?.rev ?? -Infinity);
    return newer ? { ...p, result: { rev, data: response } } : p;
  }
  if (drawable) return { ...p, result: { rev: p.rev, data: response }, error: undefined };
  return { ...p, result: undefined, error: { rev: p.rev, message: response.error, step: response.step } };
}

function revOf(key: string | null, id: string): number | null {
  if (!key?.startsWith(`${id}:`)) return null;
  const n = Number(key.slice(id.length + 1));
  return Number.isInteger(n) ? n : null;
}

export function stateOf(p: Problem): ProblemState {
  if (!p.steps.length) return { state: "empty" };
  if (p.result && p.result.rev === p.rev) {
    const data = p.result.data;
    return data.ok ? { state: "verified", data } : { state: "partial", data };
  }
  if (p.error && p.error.rev === p.rev) return { state: "error", message: p.error.message, step: p.error.step };
  return { state: "pending" };
}

/** What to draw: the checked result (whole or partial), or while recalculating, the last one the engine made. */
export function shownResult(p: Problem): { data: Worked; stale: boolean } | undefined {
  const s = stateOf(p);
  if (s.state === "verified" || s.state === "partial") return { data: s.data, stale: false };
  if (s.state === "pending" && p.result) return { data: p.result.data, stale: true };
  return undefined;
}

/** Results never travel across an import: they are recalculated from the inputs. */
export function forImport(p: Problem): Problem {
  return { ...p, result: undefined, error: undefined, rev: p.rev + 1 };
}

// ---- exact comparison of the user's own answer ---------------------------------

function parseRational(text: string): [bigint, bigint] | null {
  const t = text.trim().replace(/,/g, "").replace(/^\$/, "").replace(/%$/, "").trim();
  const mixed = /^(-?\d+)\s+(\d+)\/(\d+)$/.exec(t);
  if (mixed) {
    const [w, n, d] = [BigInt(mixed[1]), BigInt(mixed[2]), BigInt(mixed[3])];
    if (d === 0n) return null;
    const sign = w < 0n ? -1n : 1n;
    return [w * d + sign * n, d];
  }
  const frac = /^(-?\d+)\/(\d+)$/.exec(t);
  if (frac) return BigInt(frac[2]) === 0n ? null : [BigInt(frac[1]), BigInt(frac[2])];
  const dec = /^(-?)(\d*)\.?(\d*)$/.exec(t);
  if (dec && (dec[2] || dec[3])) {
    const digits = BigInt((dec[2] || "0") + dec[3]);
    const den = 10n ** BigInt(dec[3].length);
    return [dec[1] ? -digits : digits, den];
  }
  return null;
}

/** Compare the user's number with the engine's exact value. */
export function sameNumber(user: string, engineValue: string): boolean | null {
  const a = parseRational(user.replace(/[a-zA-Z²µ\s]+$/u, ""));
  const b = parseRational(engineValue);
  if (!a || !b) return null;
  return a[0] * b[1] === b[0] * a[1];
}

const asWritten = (t: string) =>
  t.replace(/\s*\(about [^)]*\)/g, "").replace(/−/g, "-").replace(/\^(\d)/g, (_, d: string) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[Number(d)]).replace(/[\s*·]/g, "");

/** Is this the engine's answer? Numbers are compared exactly. An answer in words or letters
 *  ("10x + 14", "x = 8 or x = −8") counts when it's written the same way, or lists the same
 *  numbers; otherwise null, because another way of writing it may be just as right. */
export function sameAnswer(user: string, engineValue: string): boolean | null {
  const plain = sameNumber(user, engineValue);
  if (plain !== null) return plain;
  if (asWritten(user) === asWritten(engineValue)) return true;
  const list = (t: string) => asWritten(t.replace(/\b(?:or|and)\b/g, ",")).split(",").map((x) => x.replace(/^[a-zA-Z]=/, "")).sort().join(",");
  return /=/.test(engineValue) && list(user) === list(engineValue) ? true : null;
}
