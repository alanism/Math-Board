// Pure functions that turn a problem into an engine request and decide which result is current.
import type { EngineRequest, EngineResponse, StepIn } from "../engine/protocol";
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

/** Apply a response only if it was computed for the inputs that are on screen now. */
export function applyResponse(p: Problem, response: EngineResponse): Problem {
  if (response.rev !== revKey(p)) return p; // stale: a newer edit happened while this was computing
  if (response.ok) return { ...p, result: { rev: p.rev, data: response }, error: undefined };
  return { ...p, result: undefined, error: { rev: p.rev, message: response.error, step: response.step } };
}

export function stateOf(p: Problem): ProblemState {
  if (!p.steps.length) return { state: "empty" };
  if (p.result && p.result.rev === p.rev) return { state: "verified", data: p.result.data };
  if (p.error && p.error.rev === p.rev) return { state: "error", message: p.error.message, step: p.error.step };
  return { state: "pending" };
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
