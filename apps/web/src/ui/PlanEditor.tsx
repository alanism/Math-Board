// Add or change a step by hand: pick what to do, then which numbers it uses. The same rules as
// the companion's edits apply (applyBoardEdits), so a plan made here is one the engine can run.
import { useId, useState } from "react";
import type { OpName } from "../engine/protocol";
import type { PlanStep, Problem } from "../model/types";
import { applyBoardEdits } from "../tutor/boardedit";
import { OPS, PARAMS, PARAM_FIELDS, ROLES } from "../tutor/tools";

/** The everyday ones, in plain words. The rest are listed under their own names. */
const EVERYDAY: Partial<Record<OpName, string>> = {
  add: "Add amounts together",
  subtract: "Take one amount from another",
  times: "So many of the same amount",
  share: "Share equally, or find the amount for one",
  percent_of: "Find a percent of an amount",
  percent_change: "Find how much it changed, in percent",
  as_percent: "Say one amount as a percent of another",
  scale: "Change the size, keep the ratio",
  rectangle_area: "Area of a rectangle",
  round_up_packs: "How many whole packs to buy",
  enough: "Is it enough?",
  typical: "A usual value (median beside average)",
  summary: "Average, median, range…",
  convert: "Change the unit",
  arithmetic: "Work out a written sum",
};
const MORE = (Object.keys(OPS) as OpName[]).filter((op) => !(op in EVERYDAY));

const ROLE_WORDS: Record<string, string> = {
  whole: "the whole amount", part: "the part", percent: "the percent", original: "the amount at the start", new: "the amount at the end",
  amount: "the amount now", from_count: "for how many now", to_count: "for how many you want", count: "how many", each: "the amount in each",
  total: "the total", by: "shared by", need: "what you need", per_pack: "in one pack", have: "what you have", quantity: "the amount",
};
/** The same role can mean something plainer in one kind of step. */
const roleWords = (role: string) => ROLE_WORDS[role] ?? role.replace(/_/g, " ");
const opName = (op: OpName) => EVERYDAY[op] ?? op.replace(/_/g, " ");

/** A short name nothing on the board uses yet: n1, n2… for numbers, s1, s2… for steps. */
export function freeId(p: Pick<Problem, "knowns" | "steps">, prefix: "n" | "s"): string {
  const taken = new Set([...p.knowns.map((k) => k.id), ...p.steps.map((s) => s.id)]);
  let i = 1;
  while (taken.has(`${prefix}${i}`)) i++;
  return `${prefix}${i}`;
}

export function StepForm({ problem: p, step, onSave, onClose }: { problem: Problem; step?: PlanStep; onSave: (change: Partial<Problem>) => void; onClose: () => void }) {
  const [op, setOp] = useState<OpName>(step?.op ?? "add");
  const [label, setLabel] = useState(step?.label ?? "");
  const [inputs, setInputs] = useState<Record<string, string | string[]>>(step?.inputs ?? {});
  const [params, setParams] = useState<Record<string, string>>(step?.params ?? {});
  const [problem, setProblem] = useState("");
  const uid = useId();

  // A step can use the numbers, and what any step before it comes to.
  const before = step ? p.steps.slice(0, p.steps.findIndex((s) => s.id === step.id)) : p.steps;
  const choices = [
    ...p.knowns.map((k) => ({ id: k.id, text: `${k.label || "a number with no name"}${k.value ? ` (${k.value}${k.unit ? ` ${k.unit}` : ""})` : ""}` })),
    ...before.map((s, i) => ({ id: s.id, text: `what step ${i + 1} comes to: ${s.label}` })),
  ];

  const save = () => {
    const wanted = ROLES[op].flatMap((role) => [inputs[role] ?? []].flat().filter(Boolean).map((ref) => ({ role, ref })));
    const missing = ROLES[op].find((role) => !wanted.some((w) => w.role === role));
    if (missing) return setProblem(missing === "parts" ? "Tick the amounts to use." : `Choose ${roleWords(missing)}.`);
    const action = { do: "set_step", id: step?.id ?? freeId(p, "s"), op, label: label.trim() || opName(op), inputs: wanted, ...params };
    const res = applyBoardEdits(p, [action], []);
    if (res.errors.length) return setProblem(res.errors[0].replace(/^action \d+: /, ""));
    onSave({ steps: res.change.steps });
    onClose();
  };

  return (
    <form
      className="step-form"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <label htmlFor={`${uid}-op`}>What to do</label>
      <select id={`${uid}-op`} value={op} onChange={(e) => { setOp(e.target.value as OpName); setProblem(""); }}>
        <optgroup label="Everyday">
          {(Object.keys(EVERYDAY) as OpName[]).map((o) => <option key={o} value={o}>{opName(o)}</option>)}
        </optgroup>
        <optgroup label="More kinds">
          {MORE.map((o) => <option key={o} value={o}>{opName(o)}</option>)}
        </optgroup>
      </select>
      {!(op in EVERYDAY) && <small>{OPS[op]}</small>}

      {ROLES[op].map((role) =>
        role === "parts" ? (
          <fieldset key={role}>
            <legend>Which amounts</legend>
            {choices.map((c) => {
              const picked = [inputs.parts ?? []].flat();
              return (
                <label key={c.id} className="tick">
                  <input type="checkbox" checked={picked.includes(c.id)} onChange={(e) => setInputs({ ...inputs, parts: e.target.checked ? [...picked, c.id] : picked.filter((x) => x !== c.id) })} /> {c.text}
                </label>
              );
            })}
          </fieldset>
        ) : (
          <div key={role} className="field">
            <label htmlFor={`${uid}-${role}`}>{roleWords(role)}</label>
            <select id={`${uid}-${role}`} value={String(inputs[role] ?? "")} onChange={(e) => setInputs({ ...inputs, [role]: e.target.value })}>
              <option value="">choose…</option>
              {choices.map((c) => <option key={c.id} value={c.id}>{c.text}</option>)}
            </select>
          </div>
        ),
      )}

      {(PARAMS[op] ?? []).map((name) => (
        <div key={name} className="field">
          <label htmlFor={`${uid}-${name}`}>{name}</label>
          <input id={`${uid}-${name}`} value={params[name] ?? ""} onChange={(e) => setParams({ ...params, [name]: e.target.value })} />
          <small>{(PARAM_FIELDS as Record<string, { description: string } | undefined>)[name]?.description}</small>
        </div>
      ))}

      <label htmlFor={`${uid}-label`}>What this step finds</label>
      <input id={`${uid}-label`} value={label} placeholder={opName(op)} maxLength={80} onChange={(e) => setLabel(e.target.value)} />

      {problem && <p className="error" role="alert">{problem}</p>}
      <p className="step-form-actions">
        <button type="submit" className="btn btn-primary">{step ? "Save the step" : "Add the step"}</button>{" "}
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
      </p>
    </form>
  );
}
