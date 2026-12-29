// The two tools the tutor may call. Both use the engine's fixed operations; neither runs code.
//
// The schemas use explicit lists with named fields, never open "maps": the realtime voice
// model fills only fields a schema names, and left map-shaped knowns and inputs empty in a
// real call (29 Nov 2026). Arguments in the older map form are still accepted.
import operations from "../../../../packages/ucc-math/src/ucc_math/operations.json";
import type { OpName } from "../engine/protocol";
import type { Known, PlanStep } from "../model/types";
import type { ToolDef } from "./chat";

/** How each operation is called and what it's for. One list, shared with the connector for coding
 *  tools (`ucc_math/plans.py`), so the companion and those tools are told the same thing. */
export const OPS: Record<OpName, string> = operations;

export const ROLES: Record<OpName, string[]> = {
  scale: ["amount", "from_count", "to_count"],
  percent_change: ["original", "new"],
  percent_of: ["whole", "percent"],
  as_percent: ["part", "whole"],
  add: ["parts"],
  subtract: ["whole", "part"],
  rectangle_area: ["length", "width"],
  times: ["count", "each"],
  share: ["total", "by"],
  round_up_packs: ["need", "per_pack"],
  enough: ["have", "need"],
  convert: ["quantity"],
  arithmetic: [],
  solve_linear: [],
  simplify: [],
  factor: [],
  complete_square: [],
  evaluate_at: [],
  solve_quadratic: [],
  solve_inequality: [],
  solve_system: [],
  compare: ["parts"],
  round_to: ["number"],
  estimate: [],
  root: ["number"],
  factors: ["number"],
  decimal_form: ["number"],
  distance: ["start", "end"],
  triangle_area: ["base", "height"],
  right_triangle: ["side", "other"],
  circle: ["radius"],
  box: ["length", "width", "height"],
  prism: ["base", "height"],
  round_solid: ["radius", "height"],
  sphere: ["radius"],
  slope: ["x1", "y1", "x2", "y2"],
  move_point: ["x", "y"],
  summary: ["parts"],
  typical: ["parts"],
  probability: ["ways", "total"],
  outcomes: ["parts"],
  ratio_share: ["total", "this", "rest"],
  left_over: ["total", "group"],
  whole_from: ["part", "share"],
  before_change: ["after", "percent"],
  opposite: ["number"],
  change: ["start", "end"],
  zero_pairs: ["plus", "minus"],
  power_rule: ["first", "second"],
  place_value: ["parts"],
  times_as: ["this", "than"],
  scale_factor: ["before", "after"],
  resize: ["length", "factor"],
  check_steps: [],
  read_scale: ["low", "high", "spaces", "marks"],
  elapsed: [],
  count_where: ["parts"],
  five_numbers: ["low", "q1", "middle", "q3", "high"],
  two_way: ["parts"],
  sequence: ["parts"],
  growth: ["rate"],
  repeat_factor: ["factor", "times"],
  line_through: ["slope", "x", "y"],
  line_zero: ["slope", "start"],
  combine_equations: [],
  check_rules: [],
  rectangle_around: ["length", "width"],
  side_from_around: ["around", "side"],
  find_height: ["volume", "base"],
  circle_size: ["given"],
  prism_surface: ["base", "around", "height"],
  angles: [],
  trig_ratio: ["opposite", "adjacent", "hypotenuse"],
  fourth_corner: ["x1", "y1", "x2", "y2", "x3", "y3"],
  quadrant: ["x", "y"],
  two_groups: ["first", "second", "both"],
  independent: ["first", "second", "both"],
  groups_apart: ["first", "second", "spread"],
  margin: ["estimate", "give"],
  ratio_fraction: ["this", "other"],
};

/** The text settings each operation takes, beside its inputs. */
export const PARAMS: Partial<Record<OpName, string[]>> = {
  round_up_packs: ["pack"],
  convert: ["to"],
  arithmetic: ["expr"],
  solve_linear: ["equation"],
  simplify: ["expr"],
  factor: ["expr"],
  complete_square: ["expr"],
  evaluate_at: ["expr", "at"],
  solve_quadratic: ["equation", "pick"],
  solve_inequality: ["equation"],
  solve_system: ["equation", "pick"],
  round_to: ["place"],
  estimate: ["expr"],
  root: ["degree", "place"],
  right_triangle: ["find", "place"],
  circle: ["find", "pi"],
  box: ["find"],
  prism: ["shape"],
  round_solid: ["shape", "pi"],
  sphere: ["pi"],
  slope: ["find"],
  move_point: ["move"],
  summary: ["find"],
  outcomes: ["sum"],
  left_over: ["find"],
  before_change: ["change"],
  power_rule: ["rule"],
  place_value: ["places", "find"],
  check_steps: ["lines", "expr"],
  read_scale: ["look"],
  elapsed: ["begins", "ends"],
  count_where: ["where"],
  five_numbers: ["find"],
  two_way: ["columns", "find"],
  sequence: ["find", "at"],
  growth: ["find"],
  line_through: ["direction", "find"],
  combine_equations: ["equation", "multiply", "pick"],
  check_rules: ["rules", "options"],
  find_height: ["shape"],
  circle_size: ["known", "find", "pi"],
  angles: ["angles", "rule", "find"],
  trig_ratio: ["find"],
  fourth_corner: ["find"],
  two_groups: ["find"],
  margin: ["find"],
  ratio_fraction: ["find"],
};

/** Settings an operation can't work without. */
const NEEDED = ["expr", "equation", "at", "move", "place", "places", "begins", "ends", "where", "lines", "rules", "options", "angles", "change"];
/** …except here, where they have a usual meaning when left out. */
const OPTIONAL: Partial<Record<OpName, string>> = { root: "place", right_triangle: "place", sequence: "at", check_steps: "expr" };

/** The setting a step still needs before the engine can work it out, if any. */
export function missingParam(st: Pick<PlanStep, "op" | "params">): string | undefined {
  return PARAMS[st.op]?.find((name) => NEEDED.includes(name) && !st.params?.[name] && OPTIONAL[st.op] !== name);
}

const LIMITS: Record<string, number> = { expr: 160, equation: 160, at: 80, move: 80, lines: 480, rules: 160, options: 160, angles: 80, places: 80, where: 60 }; // the engine's own limits; others 24

/** Schema fields for those settings, shared by calculate, propose_frame and edit_board. */
export const PARAM_FIELDS = {
  pack: { type: "string", description: "round_up_packs only: what a pack is called, e.g. 'cans'" },
  to: { type: "string", description: "convert only: the unit to convert to" },
  expr: { type: "string", description: "operations with expr: the expression exactly as on the page" },
  equation: { type: "string", description: "solve operations: the equation or inequality exactly as on the page; two equations with ; between them" },
  at: { type: "string", description: "evaluate_at: what each letter is, e.g. 'x = 3'; sequence: which term, or the value to find" },
  find: { type: "string", description: "which thing to find, where the operation lists choices" },
  place: { type: "string", description: "the place to round to, e.g. 'tenth'" },
  pick: { type: "string", description: "solve_quadratic, solve_system or combine_equations: give just this one" },
  shape: { type: "string", description: "prism, pyramid, cylinder or cone" },
  degree: { type: "string", description: "root only: square or cube" },
  pi: { type: "string", description: "'3.14' unless the problem says otherwise; 'exact' keeps π" },
  sum: { type: "string", description: "outcomes only: the total the dice must show" },
  move: { type: "string", description: "move_point only: the moves in order, with ; between them" },
  change: { type: "string", description: "before_change only: up or down" },
  rule: { type: "string", description: "power_rule or angles: which rule, from its list" },
  places: { type: "string", description: "place_value only: the places, biggest first" },
  lines: { type: "string", description: "check_steps only: the lines of working, with ; between them" },
  look: { type: "string", description: "read_scale only: line, beaker, protractor or clock" },
  begins: { type: "string", description: "elapsed only: a time like 9:40 or 2:30 pm" },
  ends: { type: "string", description: "elapsed only" },
  where: { type: "string", description: "count_where only: which values to count" },
  columns: { type: "string", description: "two_way only: how many columns" },
  direction: { type: "string", description: "line_through only: parallel or perpendicular" },
  multiply: { type: "string", description: "combine_equations only: the number for the first equation" },
  rules: { type: "string", description: "check_rules only: the rules, with ; between them" },
  options: { type: "string", description: "check_rules only: the choices in order, with ; between them" },
  known: { type: "string", description: "circle_size only: around or area" },
  angles: { type: "string", description: "angles only: the angles, with ; between them and ? for the missing one" },
};

const OP_NAMES = Object.keys(OPS);
const ALL_ROLES = [...new Set(Object.values(ROLES).flat())];
/** The operations the engine has, for the companion's instructions. Not in the tools' own
 *  descriptions: some tutor companies refuse one longer than 1,024 characters. */
export const OPERATIONS_GUIDE = `The operations calculate has, each with its roles, then its settings after a semicolon: ${Object.values(OPS).join("; ")}.`;

const known = {
  type: "object",
  properties: {
    id: { type: "string", description: "short name, letters/digits/_ only, e.g. 'flour'" },
    label: { type: "string", description: "plain name, e.g. 'flour in the recipe'" },
    value: { type: "string", description: "exact number as text: '300', '2.5', '3/4'" },
    unit: { type: "string", description: "unit or noun: g, kg, m, miles, m², L, gallons, $, %, servings, people…, or a rate: 'miles per gallon', '$ per gallon', '$ an hour', 'slices per pizza'" },
  },
  required: ["id", "label", "value", "unit"],
};

// The user's own words that give a number, so the board can show where it came from.
export const SOURCE = { type: "string", description: "the few words of the user's issue that give this number, copied exactly, e.g. '300 g of flour'" };

const step = {
  type: "object",
  properties: {
    id: { type: "string", description: "short name for this step's result, e.g. 'walls'" },
    op: { type: "string", enum: OP_NAMES },
    label: { type: "string", description: "what this step finds, in plain words" },
    inputs: {
      type: "array",
      description: "one entry per role the operation needs; ref is the id of a known or of an earlier step",
      items: {
        type: "object",
        properties: { role: { type: "string", enum: ALL_ROLES }, ref: { type: "string" } },
        required: ["role", "ref"],
      },
    },
    ...PARAM_FIELDS,
  },
  required: ["id", "op", "label", "inputs"],
};

export const CALCULATE: ToolDef = {
  type: "function",
  function: {
    name: "calculate",
    description:
      `Exact calculator. You must use it for every number you state that isn't given. ` +
      `List every number you use in 'knowns', then the 'steps'. The operations and their roles are listed in your instructions. ` +
      `Example: knowns [{id:"flour",label:"flour",value:"300",unit:"g"},{id:"serves",label:"serves",value:"4",unit:"servings"},{id:"want",label:"cooking for",value:"6",unit:"servings"}], ` +
      `steps [{id:"s1",op:"scale",label:"flour for 6",inputs:[{role:"amount",ref:"flour"},{role:"from_count",ref:"serves"},{role:"to_count",ref:"want"}]}]. ` +
      `Returns each step's result, plain-language reasoning and working.`,
    parameters: {
      type: "object",
      properties: {
        knowns: { type: "array", items: known, maxItems: 32, description: "every number you use; empty for operations whose numbers are in expr or equation" },
        steps: { type: "array", items: step, minItems: 1, maxItems: 12 },
      },
      required: ["knowns", "steps"],
    },
  },
};

export const PROPOSE_FRAME: ToolDef = {
  type: "function",
  function: {
    name: "propose_frame",
    description:
      `Propose how to put the user's issue into math: the knowns, the unknown, and the steps, using only the operations listed in your instructions. ` +
      `The user reviews and accepts it on their board. Never invent a number: anything the issue doesn't give goes in 'missing'.`,
    parameters: {
      type: "object",
      properties: {
        title: { type: "string" },
        want: { type: "string", description: "the unknown, in plain words" },
        knowns: { type: "array", items: { ...known, properties: { ...known.properties, hint: { type: "string" }, source: SOURCE } } },
        steps: { type: "array", items: step, minItems: 1, maxItems: 12 },
        missing: { type: "array", items: { type: "string" }, description: "information the issue doesn't give" },
      },
      required: ["title", "want", "knowns", "steps"],
    },
  },
};

// ---- accept both the list form (current) and the map form (older) -----------------

const s = (v: unknown, max = 200) => (typeof v === "string" ? v.slice(0, max) : typeof v === "number" ? String(v) : "");
const bare = (ref: string) => ref.replace(/^#/, "");

export function normalizeKnowns(raw: unknown): Known[] {
  if (Array.isArray(raw)) {
    return raw.map((k) => {
      const o = (k ?? {}) as Record<string, unknown>;
      return { id: s(o.id, 40), label: s(o.label, 80) || s(o.id, 40), value: s(o.value, 40), unit: s(o.unit, 24), hint: s(o.hint, 80) || undefined, source: s(o.source, 200) || undefined };
    });
  }
  if (raw && typeof raw === "object") {
    return Object.entries(raw as Record<string, Record<string, unknown>>).map(([id, o]) => ({
      id: s(id, 40), label: s(o?.label, 80) || s(id, 40), value: s(o?.value, 40), unit: s(o?.unit, 24), hint: s(o?.hint, 80) || undefined,
    }));
  }
  return [];
}

export function normalizeSteps(raw: unknown): PlanStep[] {
  return (Array.isArray(raw) ? raw : []).map((x) => {
    const o = (x ?? {}) as Record<string, unknown>;
    const op = s(o.op, 40) as OpName;
    const inputs: Record<string, string | string[]> = {};
    if (Array.isArray(o.inputs)) {
      for (const entry of o.inputs as Record<string, unknown>[]) {
        const role = s(entry?.role, 40);
        const ref = bare(s(entry?.ref, 40));
        if (!role || !ref) continue;
        if (role === "parts") inputs.parts = [...((inputs.parts as string[] | undefined) ?? []), ref];
        else inputs[role] = ref;
      }
    } else if (o.inputs && typeof o.inputs === "object") {
      for (const [role, v] of Object.entries(o.inputs as Record<string, unknown>)) {
        inputs[role] = Array.isArray(v) ? v.map((r) => bare(s(r, 40))) : bare(s(v, 40));
      }
    }
    const paramsRaw = (o.params && typeof o.params === "object" ? o.params : {}) as Record<string, unknown>;
    const params: Record<string, string> = {};
    for (const name of PARAMS[op] ?? []) {
      const v = s(o[name], LIMITS[name] ?? 24) || s(paramsRaw[name], LIMITS[name] ?? 24);
      if (v) params[name] = v;
    }
    return { id: s(o.id, 40), op, label: s(o.label, 80) || s(o.id, 40), inputs, params: Object.keys(params).length ? params : undefined };
  });
}

export const DRAW_ON_BOARD: ToolDef = {
  type: "function",
  function: {
    name: "draw_on_board",
    description:
      "Draw on the user's board, the way Euclid would: lengths as straight lines, areas as rectangles, circles with a compass. " +
      "Coordinates are board units (x right, y down); use the board JSON and the snapshot's grid to place things, and keep new work in the free area unless asked to change existing marks. " +
      "Tie labels to knowns with ref (a known id, or '?' for the unknown) instead of writing numbers. Your marks appear in green and the user can undo them in one step.",
    parameters: {
      type: "object",
      properties: {
        actions: {
          type: "array",
          maxItems: 24,
          items: {
            type: "object",
            properties: {
              do: { type: "string", enum: ["add_line", "add_rect", "add_circle", "add_label", "move", "erase"] },
              x1: { type: "number", description: "start x (add_line/add_rect corner/add_circle centre/add_label position)" },
              y1: { type: "number" },
              x2: { type: "number", description: "end x (add_line end/add_rect opposite corner/add_circle point on the rim)" },
              y2: { type: "number" },
              ref: { type: "string", description: "add_label: id of a known, or '?' for the unknown" },
              text: { type: "string", description: "add_label: short words, only when no known fits" },
              points_at: { type: "string", description: "add_label: id of a mark the label points at" },
              id: { type: "string", description: "move/erase: id of an existing mark or label" },
              dx: { type: "number" },
              dy: { type: "number" },
            },
            required: ["do"],
          },
        },
      },
      required: ["actions"],
    },
  },
};
