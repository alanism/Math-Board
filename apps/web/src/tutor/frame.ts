// Turn the tutor's proposed frame into board content, after checking its shape.
// The engine then calculates it before the user can accept it.
import type { OpName } from "../engine/protocol";
import type { Known, PlanStep, Problem } from "../model/types";
import { OPS } from "./tools";

export interface FrameProposal {
  title: string;
  want: string;
  knowns: Known[];
  steps: PlanStep[];
  missing: string[];
}

const ID = /^[A-Za-z][A-Za-z0-9_-]{0,39}$/;
const ROLES: Record<OpName, string[]> = {
  scale: ["amount", "from_count", "to_count"],
  percent_change: ["original", "new"],
  percent_of: ["whole", "percent"],
  add: ["parts"],
  subtract: ["whole", "part"],
  rectangle_area: ["length", "width"],
  times: ["count", "each"],
  share: ["total", "by"],
  round_up_packs: ["need", "per_pack"],
  convert: ["quantity"],
};
const str = (v: unknown, max = 200) => (typeof v === "string" ? v.slice(0, max) : "");

/** Validate the tool arguments; returns the proposal or a reason it can't be used. */
export function parseFrame(raw: unknown): { ok: true; frame: FrameProposal } | { ok: false; reason: string } {
  if (!raw || typeof raw !== "object") return { ok: false, reason: "The proposal was empty." };
  const r = raw as Record<string, unknown>;
  const knownsRaw = Array.isArray(r.knowns) ? r.knowns : [];
  const stepsRaw = Array.isArray(r.steps) ? r.steps : [];
  if (!stepsRaw.length || stepsRaw.length > 12) return { ok: false, reason: "The proposal needs 1 to 12 steps." };
  if (knownsRaw.length > 32) return { ok: false, reason: "Too many knowns." };

  const ids = new Set<string>();
  const knowns: Known[] = [];
  for (const k of knownsRaw as Record<string, unknown>[]) {
    const id = str(k?.id, 40);
    if (!ID.test(id) || ids.has(id)) return { ok: false, reason: `"${id}" isn't a usable name for a known.` };
    ids.add(id);
    knowns.push({ id, label: str(k.label, 80) || id, value: str(k.value, 40), unit: str(k.unit, 24), hint: str(k.hint, 80) || undefined });
  }
  const steps: PlanStep[] = [];
  for (const s of stepsRaw as Record<string, unknown>[]) {
    const id = str(s?.id, 40);
    const op = str(s?.op, 40) as OpName;
    if (!ID.test(id) || ids.has(id)) return { ok: false, reason: `Step "${id}" needs a unique name.` };
    if (!(op in OPS)) return { ok: false, reason: `"${op}" isn't an operation Math Board has.` };
    const inputsRaw = (s.inputs && typeof s.inputs === "object" ? s.inputs : {}) as Record<string, unknown>;
    const inputs: Record<string, string | string[]> = {};
    for (const role of ROLES[op]) {
      const v = inputsRaw[role];
      const refs = Array.isArray(v) ? v.map((x) => str(x, 40)) : [str(v, 40)];
      for (const ref of refs) if (!ids.has(ref.replace(/^#/, ""))) return { ok: false, reason: `Step "${id}" uses "${ref}", which isn't defined before it.` };
      inputs[role] = Array.isArray(v) ? refs.map((x) => x.replace(/^#/, "")) : refs[0].replace(/^#/, "");
    }
    const paramsRaw = (s.params && typeof s.params === "object" ? s.params : {}) as Record<string, unknown>;
    const params: Record<string, string> = {};
    if (op === "round_up_packs" && paramsRaw.pack) params.pack = str(paramsRaw.pack, 24);
    if (op === "convert") params.to = str(paramsRaw.to, 24);
    steps.push({ id, op, label: str(s.label, 80) || id, inputs, params: Object.keys(params).length ? params : undefined });
    ids.add(id);
  }
  const missing = (Array.isArray(r.missing) ? r.missing : []).map((m) => str(m, 120)).filter(Boolean).slice(0, 10);
  return { ok: true, frame: { title: str(r.title, 80) || "Untitled", want: str(r.want, 120), knowns, steps, missing } };
}

/** The board fields a frame replaces. The issue text stays the user's own. */
export function applyFrame(p: Problem, f: FrameProposal): Partial<Problem> {
  const missingKnowns: Known[] = f.missing.map((m, i) => ({ id: `missing_${i + 1}`, label: m, value: "", unit: "", hint: "not given yet" }));
  return {
    title: f.title || p.title,
    want: f.want,
    knowns: [...f.knowns, ...missingKnowns],
    steps: f.steps,
    kindId: "tutor",
    revealed: false,
    hintsShown: 0,
  };
}
