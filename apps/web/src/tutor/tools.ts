// The two tools the tutor may call. Both use the engine's fixed operations; neither runs code.
import type { OpName } from "../engine/protocol";
import type { ToolDef } from "./meta";

export const OPS: Record<OpName, string> = {
  scale: "scale(amount, from_count, to_count): same ratio, different size",
  percent_change: "percent_change(original, new): change measured against the original",
  percent_of: "percent_of(whole, percent): that percent of the whole",
  add: "add(parts: [ids]): total",
  subtract: "subtract(whole, part): what is left",
  rectangle_area: "rectangle_area(length, width)",
  times: "times(count, each): equal groups",
  share: "share(total, by): per one, or how many times one fits in the other",
  round_up_packs: "round_up_packs(need, per_pack; params.pack = noun like 'cans'): whole packs to buy",
  convert: "convert(quantity; params.to = unit)",
};

const OP_NAMES = Object.keys(OPS);
const OP_LIST = Object.values(OPS).join("; ");

const quantity = {
  type: "object",
  properties: {
    label: { type: "string", description: "plain name, e.g. 'flour in the recipe'" },
    value: { type: "string", description: "exact number as text: '300', '2.5', '3/4'" },
    unit: { type: "string", description: "unit or noun: g, kg, m, m², L, $, %, servings, people…" },
  },
  required: ["label", "value", "unit"],
};

const step = {
  type: "object",
  properties: {
    id: { type: "string", description: "short id, letters/digits/_ only" },
    op: { type: "string", enum: OP_NAMES },
    label: { type: "string", description: "what this step finds, in plain words" },
    inputs: {
      type: "object",
      description: "role → id of a known or an earlier step (for add.parts: a list of ids)",
      additionalProperties: { anyOf: [{ type: "string" }, { type: "array", items: { type: "string" } }] },
    },
    params: { type: "object", additionalProperties: { type: "string" } },
  },
  required: ["id", "op", "label", "inputs"],
};

export const CALCULATE: ToolDef = {
  type: "function",
  function: {
    name: "calculate",
    description:
      `Exact calculator. You must use it for every number you state that isn't given. ` +
      `Operations and their roles: ${OP_LIST}. Returns each step's result, plain-language reasoning and working.`,
    parameters: {
      type: "object",
      properties: {
        knowns: { type: "object", description: "id → quantity", additionalProperties: quantity },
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
        knowns: { type: "array", items: { ...quantity, properties: { id: { type: "string" }, ...quantity.properties, hint: { type: "string" } }, required: ["id", ...quantity.required] } },
        steps: { type: "array", items: step, minItems: 1, maxItems: 12 },
        missing: { type: "array", items: { type: "string" }, description: "information the issue doesn't give" },
      },
      required: ["title", "want", "knowns", "steps"],
    },
  },
};
