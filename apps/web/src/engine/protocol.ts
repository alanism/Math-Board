// Shapes of the ucc-math JSON contract (engine.py, request version 1).

export type OpName =
  | "scale"
  | "percent_change"
  | "percent_of"
  | "as_percent"
  | "add"
  | "subtract"
  | "rectangle_area"
  | "times"
  | "share"
  | "round_up_packs"
  | "convert"
  | "arithmetic"
  | "solve_linear";

export interface QuantityIn {
  value: string;
  unit: string;
  label?: string;
}

export type InputRef = string | QuantityIn; // "#known" / "#step" or an inline quantity

export interface StepIn {
  id: string;
  op: OpName;
  label: string;
  inputs: Record<string, InputRef | InputRef[]>;
  params?: Record<string, string>;
}

export interface EngineRequest {
  v: 1;
  rev: string;
  knowns: Record<string, QuantityIn>;
  steps: StepIn[];
}

export interface QuantityOut {
  value: string;
  unit: string;
  display: string;
}

export interface UsedInput extends QuantityOut {
  role: string;
  ref: string | null;
  label: string;
}

export interface Picture {
  type: string;
  [key: string]: unknown;
}

export interface StepOut {
  id: string;
  op: OpName;
  label: string;
  kind: string;
  inputs: UsedInput[];
  result: QuantityOut;
  say: string[];
  math: string[];
  picture: Picture;
}

export interface EngineOk {
  ok: true;
  engine: string;
  rev: string | null;
  shape: string;
  kind: string;
  knowns: (QuantityOut & { id: string; label: string })[];
  steps: StepOut[];
  answer: QuantityOut & { step: string; label: string };
}

export interface EngineFail {
  ok: false;
  engine?: string;
  rev: string | null;
  error: string;
  step?: string;
}

export type EngineResponse = EngineOk | EngineFail;

export const MAX_REQUEST_BYTES = 4096;
