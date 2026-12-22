// The two tools the tutor may call. Both use the engine's fixed operations; neither runs code.
//
// The schemas use explicit lists with named fields, never open "maps": the realtime voice
// model fills only fields a schema names, and left map-shaped knowns and inputs empty in a
// real call (29 Nov 2026). Arguments in the older map form are still accepted.
import type { OpName } from "../engine/protocol";
import type { Known, PlanStep } from "../model/types";
import type { ToolDef } from "./meta";

export const OPS: Record<OpName, string> = {
  scale: "scale(amount, from_count, to_count): same ratio, different size",
  percent_change: "percent_change(original, new): change measured against the original",
  percent_of: "percent_of(whole, percent): that percent of the whole",
  as_percent: "as_percent(part, whole): what percent of the whole the part is",
  add: "add(parts, parts, …): total; give one 'parts' input per piece",
  subtract: "subtract(whole, part): what is left",
  rectangle_area: "rectangle_area(length, width)",
  times: "times(count, each): equal groups, or an amount at a rate (24 gallons at '$ per gallon' 3.89 → dollars)",
  share: "share(total, by): per one; how many times one fits; with a rate, how much it takes (680 miles by 'miles per gallon' 28 → gallons); two different kinds make a rate ($45 by 12 gallons → $ per gallon)",
  round_up_packs: "round_up_packs(need, per_pack; pack = noun like 'cans'): whole packs to buy",
  convert: "convert(quantity; to = unit)",
  arithmetic: "arithmetic(; expr = the exercise exactly as written, e.g. '3/4 + 2/3', '2 + 3 × 4', '15% of 80', '√96', '8^(4/3)'): exact value with school working",
  solve_linear: "solve_linear(; equation = one-unknown equation as written, e.g. '3x + 5 = 20'): the unknown's value, balanced step by step",
  simplify: "simplify(; expr = '2(x + 1) + 3x'): opens brackets and collects like terms",
  factor: "factor(; expr = 'x² − 16'): as a product of brackets",
  complete_square: "complete_square(; expr = quadratic): vertex form, and the lowest or highest value",
  evaluate_at: "evaluate_at(; expr = 'x² − 5x', at = 'x = 3'): put numbers in for letters",
  solve_quadratic: "solve_quadratic(; equation = 'x² = 64', optional pick = positive, larger or smaller)",
  solve_inequality: "solve_inequality(; equation = '−2x + 8 > 10')",
  solve_system: "solve_system(; equation = both equations with ; between them, optional pick = one letter)",
  compare: "compare(parts, parts, …): in order, least to greatest",
  round_to: "round_to(number; place = 'ten', 'tenth', 'whole number'…)",
  estimate: "estimate(; expr = '39.8 × 4.1'): with easy numbers nearby",
  root: "root(number; degree = square or cube, place = 'tenth'): also the side of a square from its area",
  factors: "factors(number): factor pairs, prime or not",
  decimal_form: "decimal_form(number = a fraction): its decimal, and whether it ends or repeats",
  distance: "distance(start, end): how far apart on a number line",
  triangle_area: "triangle_area(base, height)",
  right_triangle: "right_triangle(side, other; find = long or short): the third side",
  circle: "circle(radius; find = area or around, pi = '3.14' or 'exact')",
  box: "box(length, width, height; find = volume or surface)",
  prism: "prism(base = area of the base, height; shape = prism or pyramid): volume",
  round_solid: "round_solid(radius, height; shape = cylinder or cone, pi): volume",
  sphere: "sphere(radius; pi): volume",
  slope: "slope(x1, y1, x2, y2; find = slope or start): a line through two points",
  move_point: "move_point(x, y; move = 'translate 2 -1; reflect x-axis; rotate 90 clockwise; dilate 0.5')",
  summary: "summary(parts, parts, …; find = mean, median, range, iqr, mad, q1 or q3)",
  probability: "probability(ways, total): the chance",
  outcomes: "outcomes(parts, parts, … = choices in each group; optional sum = the total dice must show): how many ways",
  ratio_share: "ratio_share(total, this, rest): one side's share when a total is split this : rest",
};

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
  probability: ["ways", "total"],
  outcomes: ["parts"],
  ratio_share: ["total", "this", "rest"],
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
};

/** Settings an operation can't work without. */
const NEEDED = ["expr", "equation", "at", "move", "place"];
const OPTIONAL_PLACE: OpName[] = ["root", "right_triangle"];

/** The setting a step still needs before the engine can work it out, if any. */
export function missingParam(st: Pick<PlanStep, "op" | "params">): string | undefined {
  return PARAMS[st.op]?.find((name) => NEEDED.includes(name) && !st.params?.[name] && !(name === "place" && OPTIONAL_PLACE.includes(st.op)));
}

const LIMITS: Record<string, number> = { expr: 160, equation: 160, at: 80, move: 80 }; // the engine's own limits; others 24

/** Schema fields for those settings, shared by calculate, propose_frame and edit_board. */
export const PARAM_FIELDS = {
  pack: { type: "string", description: "round_up_packs only: what a pack is called, e.g. 'cans'" },
  to: { type: "string", description: "convert only: the unit to convert to" },
  expr: { type: "string", description: "operations with expr: the expression exactly as on the page" },
  equation: { type: "string", description: "solve operations: the equation or inequality exactly as on the page; two equations with ; between them" },
  at: { type: "string", description: "evaluate_at only: what each letter is, e.g. 'x = 3'" },
  find: { type: "string", description: "which thing to find, where the operation lists choices" },
  place: { type: "string", description: "the place to round to, e.g. 'tenth'" },
  pick: { type: "string", description: "solve_quadratic or solve_system: give just this answer" },
  shape: { type: "string", description: "prism, pyramid, cylinder or cone" },
  degree: { type: "string", description: "root only: square or cube" },
  pi: { type: "string", description: "'3.14' unless the problem says otherwise; 'exact' keeps π" },
  sum: { type: "string", description: "outcomes only: the total the dice must show" },
  move: { type: "string", description: "move_point only: the moves in order, with ; between them" },
};

const OP_NAMES = Object.keys(OPS);
const ALL_ROLES = [...new Set(Object.values(ROLES).flat())];
const OP_LIST = Object.values(OPS).join("; ");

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
      `List every number you use in 'knowns', then the 'steps'. Operations and their roles: ${OP_LIST}. ` +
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
      `Propose how to put the user's issue into math: the knowns, the unknown, and the steps, using only these operations: ${OP_LIST}. ` +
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
