// The companion edits the board directly: the title, the unknown, the knowns and the steps.
// Each turn's edits land as one change the user undoes with Ctrl+Z, listed in plain words.
// A number the user never gave (and no photo showed) is marked "assumed" on the board, so a
// guess is never shown as a fact; and every step is checked against the engine's operations.
import type { OpName } from "../engine/protocol";
import type { Known, PlanStep, Problem } from "../model/types";
import { ungrounded } from "./guard";
import type { ToolDef } from "./meta";
import { OPS, ROLES, SOURCE, normalizeKnowns, normalizeSteps } from "./tools";

const ID = /^[A-Za-z][A-Za-z0-9_-]{0,39}$/;
const ALL_ROLES = [...new Set(Object.values(ROLES).flat())];

export const EDIT_BOARD: ToolDef = {
  type: "function",
  function: {
    name: "edit_board",
    description:
      "Change the user's board directly: set the title or the unknown, add, change or remove a known, add, change or remove a step. " +
      "Steps use only these operations: " + Object.values(OPS).join("; ") + ". " +
      "Use the user's numbers and numbers read from their photos and files; a number you supply yourself is shown to the user as an assumption. " +
      "Remove a step before removing a known it uses. All changes in one turn are undone together with Ctrl+Z.",
    parameters: {
      type: "object",
      properties: {
        actions: {
          type: "array",
          maxItems: 40,
          items: {
            type: "object",
            properties: {
              do: { type: "string", enum: ["set_title", "set_unknown", "set_known", "remove_known", "set_step", "remove_step"] },
              id: { type: "string", description: "set_known/remove_known/set_step/remove_step: short name, letters/digits/_ only" },
              text: { type: "string", description: "set_title/set_unknown: the new text" },
              label: { type: "string", description: "set_known/set_step: plain name" },
              value: { type: "string", description: "set_known: exact number as text" },
              unit: { type: "string", description: "set_known: unit or noun" },
              assumed: { type: "boolean", description: "set_known: true if this is your best guess, not something the user gave" },
              source: { ...SOURCE, description: `set_known: ${SOURCE.description}` },
              op: { type: "string", enum: Object.keys(OPS), description: "set_step" },
              inputs: {
                type: "array",
                description: "set_step: one entry per role; ref is a known id or an earlier step id",
                items: { type: "object", properties: { role: { type: "string", enum: ALL_ROLES }, ref: { type: "string" } }, required: ["role", "ref"] },
              },
              pack: { type: "string" },
              to: { type: "string" },
              expr: { type: "string", description: "arithmetic steps: the expression as written" },
              equation: { type: "string", description: "solve_linear steps: the equation as written" },
            },
            required: ["do"],
          },
        },
      },
      required: ["actions"],
    },
  },
};

export interface BoardEdit {
  change: Pick<Problem, "title" | "want" | "knowns" | "steps">;
  summary: string[]; // "set the wall height to 2.5 m", in plain words
  errors: string[];
}

type Board = Pick<Problem, "title" | "want" | "knowns" | "steps">;

/** Apply the companion's edits to a copy of the board. `allowed` are the numbers the user gave
 *  (their words, the knowns already on the board, what was read from their photos and files). */
export function applyBoardEdits(board: Board, actions: unknown, allowed: string[]): BoardEdit {
  let { title, want, knowns, steps } = { ...board, knowns: [...board.knowns], steps: [...board.steps] };
  const summary: string[] = [];
  const errors: string[] = [];
  const list = (Array.isArray(actions) ? actions : []).slice(0, 40) as Record<string, unknown>[];
  const usedBy = (id: string) => steps.filter((st) => Object.values(st.inputs).flat().includes(id)).map((st) => st.id);

  list.forEach((a, i) => {
    const where = `action ${i + 1}`;
    const id = typeof a.id === "string" ? a.id.trim() : "";
    switch (a.do) {
      case "set_title": {
        const t = typeof a.text === "string" ? a.text.trim().slice(0, 80) : "";
        if (!t) return void errors.push(`${where}: no title text`);
        title = t;
        summary.push(`renamed the problem "${t}"`);
        return;
      }
      case "set_unknown": {
        const t = typeof a.text === "string" ? a.text.trim().slice(0, 120) : "";
        if (!t) return void errors.push(`${where}: no text for the unknown`);
        want = t;
        summary.push(`set what we want to find: ${t}`);
        return;
      }
      case "set_known": {
        if (!ID.test(id)) return void errors.push(`${where}: "${id}" isn't a usable name`);
        if (steps.some((st) => st.id === id)) return void errors.push(`${where}: "${id}" is already a step's name`);
        const [k] = normalizeKnowns([a]);
        const old = knowns.find((x) => x.id === id);
        const given = typeof a.value === "string" || typeof a.value === "number";
        const value = given ? String(a.value).slice(0, 40) : old?.value ?? "";
        // Strict: on the board even a small number is a claim; only 0, 1, 2 (a round trip, two
        // coats, both sides) and everyday constants (12 months, 100 percent) pass unsaid.
        const guessed = !!value.trim() && ungrounded([value], allowed, 2).length > 0;
        const next: Known = {
          id,
          label: (typeof a.label === "string" && a.label.trim() ? k.label : old?.label) || id,
          value,
          unit: typeof a.unit === "string" ? k.unit : old?.unit ?? "",
          hint: old?.hint,
          assumed: guessed || a.assumed === true || undefined,
          // A number the companion puts on the board is what the problem gives: the original. A
          // relabel leaves a what-if the user is trying as it is.
          original: given || old?.original === undefined ? value : old.original,
          source: (typeof a.source === "string" && a.source.trim() ? a.source.trim().slice(0, 200) : undefined) ?? (old && old.value === value ? old.source : undefined),
        };
        if (!next.source) delete next.source;
        if (!next.assumed) delete next.assumed;
        knowns = old ? knowns.map((x) => (x.id === id ? next : x)) : [...knowns, next];
        const shown = `${next.label}${value ? ` = ${value}${next.unit ? ` ${next.unit}` : ""}` : ""}${next.assumed ? " (assumed: change it if you know better)" : ""}`;
        summary.push(old ? `changed ${shown}` : `added ${shown}`);
        return;
      }
      case "remove_known": {
        if (!knowns.some((x) => x.id === id)) return void errors.push(`${where}: there's no known "${id}"`);
        const users = usedBy(id);
        if (users.length) return void errors.push(`${where}: "${id}" is used by step ${users.join(", ")}; change or remove that step first`);
        const label = knowns.find((x) => x.id === id)!.label;
        knowns = knowns.filter((x) => x.id !== id);
        summary.push(`removed ${label}`);
        return;
      }
      case "set_step": {
        if (!ID.test(id)) return void errors.push(`${where}: "${id}" isn't a usable step name`);
        if (knowns.some((x) => x.id === id)) return void errors.push(`${where}: "${id}" is already a known's name`);
        const [st] = normalizeSteps([a]) as PlanStep[];
        const op = st.op as OpName;
        if (!(op in OPS)) return void errors.push(`${where}: "${String(a.op)}" isn't an operation Math Board has`);
        const pos = steps.findIndex((x) => x.id === id);
        const before = new Set([...knowns.map((x) => x.id), ...steps.slice(0, pos === -1 ? steps.length : pos).map((x) => x.id)]);
        for (const role of ROLES[op]) {
          const v = st.inputs[role];
          if (v === undefined || (Array.isArray(v) && !v.length)) return void errors.push(`${where}: step "${id}" is missing its ${role.replace("_", " ")}`);
          for (const ref of Array.isArray(v) ? v : [v]) if (!before.has(ref)) return void errors.push(`${where}: step "${id}" uses "${ref}", which isn't on the board before it`);
        }
        for (const role of Object.keys(st.inputs)) if (!ROLES[op].includes(role)) delete st.inputs[role];
        if (op === "arithmetic" && !st.params?.expr) return void errors.push(`${where}: an arithmetic step needs expr`);
        if (op === "solve_linear" && !st.params?.equation) return void errors.push(`${where}: a solve_linear step needs equation`);
        const step: PlanStep = { ...st, id, label: st.label || id };
        steps = pos === -1 ? [...steps, step] : steps.map((x) => (x.id === id ? step : x));
        summary.push(`${pos === -1 ? "added" : "changed"} the step "${step.label}"`);
        return;
      }
      case "remove_step": {
        const pos = steps.findIndex((x) => x.id === id);
        if (pos === -1) return void errors.push(`${where}: there's no step "${id}"`);
        const later = steps.slice(pos + 1).filter((st) => Object.values(st.inputs).flat().includes(id));
        if (later.length) return void errors.push(`${where}: step ${later.map((x) => x.id).join(", ")} uses "${id}"; change or remove it first`);
        summary.push(`removed the step "${steps[pos].label}"`);
        steps = steps.filter((x) => x.id !== id);
        return;
      }
      default:
        errors.push(`${where}: unknown action "${String(a.do)}"`);
    }
  });
  if (steps.length > 12) {
    errors.push("A board holds at most 12 steps; the extra ones weren't added.");
    steps = steps.slice(0, 12);
  }
  return { change: { title, want, knowns, steps }, summary, errors };
}
