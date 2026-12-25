// Turn the tutor's proposed frame into board content, after checking its shape.
// The engine then calculates it before the user can accept it.
import type { Known, PlanStep, Problem } from "../model/types";
import { OPS, ROLES, missingParam, normalizeKnowns, normalizeSteps } from "./tools";

export interface FrameProposal {
  title: string;
  want: string;
  knowns: Known[];
  steps: PlanStep[];
  missing: string[];
}

const ID = /^[A-Za-z][A-Za-z0-9_-]{0,39}$/;
const str = (v: unknown, max = 200) => (typeof v === "string" ? v.slice(0, max) : "");

/** Validate the tool arguments (list or map form); returns the proposal or a reason it can't be used. */
export function parseFrame(raw: unknown): { ok: true; frame: FrameProposal } | { ok: false; reason: string } {
  if (!raw || typeof raw !== "object") return { ok: false, reason: "The proposal was empty." };
  const r = raw as Record<string, unknown>;
  const knowns = normalizeKnowns(r.knowns);
  const steps = normalizeSteps(r.steps);
  if (!steps.length || steps.length > 12) return { ok: false, reason: "The proposal needs 1 to 12 steps." };
  if (knowns.length > 32) return { ok: false, reason: "Too many knowns." };
  const ids = new Set<string>();
  for (const k of knowns) {
    if (!ID.test(k.id) || ids.has(k.id)) return { ok: false, reason: `"${k.id}" isn't a usable name for a known.` };
    ids.add(k.id);
  }
  for (const st of steps) {
    if (!ID.test(st.id) || ids.has(st.id)) return { ok: false, reason: `Step "${st.id}" needs a unique name.` };
    if (!(st.op in OPS)) return { ok: false, reason: `"${st.op}" isn't an operation Math Board has.` };
    for (const role of ROLES[st.op]) {
      const v = st.inputs[role];
      if (v === undefined || (Array.isArray(v) && !v.length)) return { ok: false, reason: `Step "${st.id}" is missing its ${role.replace("_", " ")}.` };
      for (const ref of Array.isArray(v) ? v : [v]) {
        if (!ids.has(ref)) return { ok: false, reason: `Step "${st.id}" uses "${ref}", which isn't defined before it.` };
      }
    }
    for (const role of Object.keys(st.inputs)) if (!ROLES[st.op].includes(role)) delete st.inputs[role];
    const lacks = missingParam(st);
    if (lacks) return { ok: false, reason: `Step "${st.id}" needs ${lacks}.` };
    ids.add(st.id);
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
    // What the user's words give is the original; a number not given yet is filled in later.
    knowns: [...f.knowns.map((k) => ({ ...k, original: k.value })), ...missingKnowns.map((k) => ({ ...k, original: "" }))],
    steps: f.steps,
    kindId: "tutor",
    revealed: false,
    followed: 0,
    hintsShown: 0,
  };
}
