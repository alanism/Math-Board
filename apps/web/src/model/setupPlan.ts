// How a plan for a test question is put together, from numbers read off its picture or its words.
import type { OpName } from "../engine/protocol";
import type { Setup } from "./setup";
import type { Known } from "./types";

export type Input = readonly [role: string, label: string, value: unknown, unit?: string];
export interface Part {
  op: OpName;
  label: string;
  nums?: Input[]; // read from the question; a value like "#s1" is an earlier step's answer
  params?: Record<string, string>;
}

export const NUM = "[−-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+)(?:\\/\\d+| \\d+\\/\\d+)?";
export const MINUS = /−/g;
const NUMBER = new RegExp(`^${NUM}$`);

/** A number as the engine reads it, or null. Ticks between marks can come as 7.000000001. */
export function numeral(v: unknown): string | null {
  if (typeof v === "number") return Number.isFinite(v) && Math.abs(v) < 1e12 ? String(Math.round(v * 1e6) / 1e6) : null;
  if (typeof v !== "string") return null;
  const t = v.trim().replace(/−/g, "-").replace(/^\$/, "").replace(/(\d),(?=\d{3}\b)/g, "$1");
  return t.length <= 24 && NUMBER.test(t) ? t : null;
}

/** One plan of a step or more. A number that can't be read makes no plan. */
export function plan(want: string, ...parts: Part[]): Setup | null {
  const knowns: Known[] = [];
  const steps: Setup["steps"] = [];
  for (const [i, part] of parts.entries()) {
    const inputs: Record<string, string | string[]> = {};
    for (const [role, label, value, unit = ""] of part.nums ?? []) {
      let ref: string;
      if (typeof value === "string" && value.startsWith("#s")) ref = value.slice(1);
      else {
        const n = numeral(value);
        if (n === null) return null;
        const same = role !== "parts" && knowns.find((k) => k.label === label && k.value === n && k.unit === unit);
        ref = same ? same.id : `n${knowns.length + 1}`;
        if (!same) knowns.push({ id: ref, label, value: n, original: n, unit, hint: "from the question" });
      }
      if (role === "parts") inputs.parts = [...((inputs.parts as string[] | undefined) ?? []), ref];
      else inputs[role] = ref;
    }
    steps.push({ id: `s${i + 1}`, op: part.op, label: part.label, inputs, params: part.params ?? {} });
  }
  return knowns.length > 40 ? null : { want, knowns, steps };
}

export const given = (list: (Setup | null)[]): Setup[] => list.filter((s): s is Setup => !!s);
