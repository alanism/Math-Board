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
  | "enough"
  | "convert"
  | "arithmetic"
  | "solve_linear"
  // expressions and equations, from text
  | "simplify"
  | "factor"
  | "complete_square"
  | "evaluate_at"
  | "solve_quadratic"
  | "solve_inequality"
  | "solve_system"
  // number sense
  | "compare"
  | "round_to"
  | "estimate"
  | "root"
  | "factors"
  | "decimal_form"
  | "distance"
  // shapes and coordinates
  | "triangle_area"
  | "right_triangle"
  | "circle"
  | "box"
  | "prism"
  | "round_solid"
  | "sphere"
  | "slope"
  | "move_point"
  // data and chance
  | "summary"
  | "typical"
  | "probability"
  | "outcomes"
  | "ratio_share"
  // how numbers go together
  | "left_over"
  | "whole_from"
  | "before_change"
  | "opposite"
  | "change"
  | "zero_pairs"
  | "power_rule"
  | "place_value"
  | "times_as"
  | "scale_factor"
  | "resize"
  | "check_steps"
  // reading pictures
  | "read_scale"
  | "elapsed"
  | "count_where"
  | "five_numbers"
  | "two_way"
  // patterns, lines and rules
  | "sequence"
  | "growth"
  | "repeat_factor"
  | "line_through"
  | "line_zero"
  | "combine_equations"
  | "check_rules"
  // shapes worked backwards
  | "rectangle_around"
  | "side_from_around"
  | "find_height"
  | "circle_size"
  | "prism_surface"
  | "angles"
  | "trig_ratio"
  | "fourth_corner"
  | "quadrant"
  // two groups and spreads
  | "two_groups"
  | "independent"
  | "groups_apart"
  | "margin"
  | "ratio_fraction";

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
  value: string; // an exact number, or for an answer that isn't one number its text: "10x + 14"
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
  check?: string; // another way to see the result is right, worked backwards from it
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

/** A number the plan needs that is blank (problem: null) or can't be read yet (problem says why). */
export interface Need {
  id: string;
  label: string;
  problem: string | null;
}

/** A step held up by missing numbers: the known ids it is waiting for. */
export interface Waiting {
  id: string;
  op: OpName;
  label: string;
  needs: string[];
}

/** Everything that could be worked out without the missing numbers. Not an answer, so ok is
 *  false and error says what's still needed, for callers that only want a whole answer. */
export interface EnginePartial {
  ok: false;
  partial: true;
  engine: string;
  rev: string | null;
  error: string;
  needs: Need[];
  knowns: (QuantityOut & { id: string; label: string })[];
  steps: StepOut[];
  waiting: Waiting[];
}

export type EngineResponse = EngineOk | EngineFail | EnginePartial;

/** A calculation the board can draw from: the whole of it, or as much as the numbers allow. */
export type Worked = EngineOk | EnginePartial;

export function isPartial(r: EngineResponse): r is EnginePartial {
  return r.ok === false && "partial" in r && r.partial === true;
}

export const MAX_REQUEST_BYTES = 4096;
