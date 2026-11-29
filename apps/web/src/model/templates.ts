// Starter frames: common shapes of everyday problems.
// Each one is a way of seeing, the way Euclid would draw it before naming it.
import type { Known, PlanStep, Problem } from "./types";

export interface Frame {
  id: string;
  name: string;
  family: "Home" | "Money" | "Work" | "Family";
  question: string; // the shape of the problem in one sentence
  title: string;
  issue: string;
  want: string;
  knowns: Known[];
  steps: PlanStep[];
}

const k = (id: string, label: string, value: string, unit: string, hint?: string): Known => ({ id, label, value, unit, hint });

export const FRAMES: Frame[] = [
  {
    id: "recipe",
    name: "Scale a recipe",
    family: "Home",
    question: "Same proportions, different size.",
    title: "Flour for six",
    issue: "The recipe makes 4 servings with 300 g of flour. I'm cooking for 6.",
    want: "Flour for 6 servings",
    knowns: [
      k("flour", "flour in the recipe", "300", "g", "the amount to scale"),
      k("serves", "recipe serves", "4", "servings", "the size it was written for"),
      k("cooking_for", "cooking for", "6", "servings", "the size you want"),
    ],
    steps: [{ id: "answer", op: "scale", label: "Flour for the new size", inputs: { amount: "flour", from_count: "serves", to_count: "cooking_for" } }],
  },
  {
    id: "growth",
    name: "How much did it grow?",
    family: "Work",
    question: "A change, measured against where it started.",
    title: "Attendance growth",
    issue: "My draft says attendance grew from 40 last year to 50 this year. What percentage is that?",
    want: "Growth as a percentage",
    knowns: [
      k("before", "last year", "40", "people", "where it started"),
      k("after", "this year", "50", "people", "where it ended"),
    ],
    steps: [{ id: "answer", op: "percent_change", label: "Change against the start", inputs: { original: "before", new: "after" } }],
  },
  {
    id: "paint",
    name: "Paint a room",
    family: "Home",
    question: "Unfold the walls into one long rectangle, then count cans.",
    title: "Paint for the bedroom",
    issue: "The bedroom is 4 m by 3 m with 2.5 m walls. One door and one window, about 4 m² together. Two coats. A can covers 10 m².",
    want: "Cans of paint to buy",
    knowns: [
      k("around", "distance around the room", "14", "m", "4 + 3 + 4 + 3"),
      k("height", "wall height", "2.5", "m"),
      k("openings", "door and window", "4", "m²", "not painted"),
      k("coats", "coats", "2", "coats"),
      k("can", "one can covers", "10", "m²"),
    ],
    steps: [
      { id: "walls", op: "rectangle_area", label: "All the walls, unfolded flat", inputs: { length: "around", width: "height" } },
      { id: "paintable", op: "subtract", label: "Wall that gets paint", inputs: { whole: "walls", part: "openings" } },
      { id: "cover", op: "times", label: "Area to cover, all coats", inputs: { count: "coats", each: "paintable" } },
      { id: "answer", op: "round_up_packs", label: "Cans to buy", inputs: { need: "cover", per_pack: "can" }, params: { pack: "cans" } },
    ],
  },
  {
    id: "fit",
    name: "Will it fit?",
    family: "Home",
    question: "Lay the pieces along one line and see what's left.",
    title: "Room to walk past the sofa",
    issue: "The room is 240 cm across. The sofa takes 90 cm from one wall and a shelf takes 60 cm from the other. I want an 80 cm walkway.",
    want: "Space left to walk",
    knowns: [
      k("room", "room across", "240", "cm"),
      k("sofa", "sofa depth", "90", "cm"),
      k("shelf", "shelf depth", "60", "cm"),
    ],
    steps: [
      { id: "used", op: "add", label: "Space the furniture takes", inputs: { parts: ["sofa", "shelf"] } },
      { id: "answer", op: "subtract", label: "Walkway left", inputs: { whole: "room", part: "used" } },
    ],
  },
  {
    id: "per-one",
    name: "Cost per one",
    family: "Money",
    question: "Share a total equally to see what one is worth.",
    title: "Cost per order",
    issue: "We spent $120 on an ad and it brought 16 orders. What did each order cost us?",
    want: "Cost of one order",
    knowns: [k("spend", "ad spend", "120", "$"), k("orders", "orders", "16", "orders")],
    steps: [{ id: "answer", op: "share", label: "Spend shared across orders", inputs: { total: "spend", by: "orders" } }],
  },
  {
    id: "buffer",
    name: "Buy enough, with a margin",
    family: "Work",
    question: "Add a safety margin, then round up to whole packs.",
    title: "Tea for tomorrow",
    issue: "Tomorrow's drinks need 18.8 L of tea. I want 10% extra in case we're busy. Tea comes in 1 L packs.",
    want: "Packs to order",
    knowns: [
      k("tea", "tea needed", "18.8", "L"),
      k("margin", "safety margin", "10", "%"),
      k("pack", "one pack", "1", "L"),
    ],
    steps: [
      { id: "extra", op: "percent_of", label: "The margin", inputs: { whole: "tea", percent: "margin" } },
      { id: "need", op: "add", label: "Tea with the margin", inputs: { parts: ["tea", "extra"] } },
      { id: "answer", op: "round_up_packs", label: "Packs to order", inputs: { need: "need", per_pack: "pack" }, params: { pack: "packs" } },
    ],
  },
  {
    id: "floor",
    name: "Cover a floor",
    family: "Home",
    question: "A floor is a rectangle of squares; boxes cover so many squares each.",
    title: "Flooring for the office",
    issue: "The office floor is 3.6 m by 2.8 m. Each box of planks covers 2.2 m².",
    want: "Boxes of flooring",
    knowns: [
      k("length", "floor length", "3.6", "m"),
      k("width", "floor width", "2.8", "m"),
      k("box", "one box covers", "2.2", "m²"),
    ],
    steps: [
      { id: "area", op: "rectangle_area", label: "Floor area", inputs: { length: "length", width: "width" } },
      { id: "answer", op: "round_up_packs", label: "Boxes to buy", inputs: { need: "area", per_pack: "box" }, params: { pack: "boxes" } },
    ],
  },
  {
    id: "homework",
    name: "Share equally",
    family: "Family",
    question: "Split a whole into equal parts.",
    title: "Homework: sharing pizza",
    issue: "3 pizzas are shared equally by 4 friends. How much pizza does each friend get?",
    want: "Pizza for one friend",
    knowns: [k("pizzas", "pizzas", "3", "pizzas"), k("friends", "friends", "4", "friends")],
    steps: [{ id: "answer", op: "share", label: "Pizza per friend", inputs: { total: "pizzas", by: "friends" } }],
  },
];

let counter = 0;
export function newId(prefix = "p"): string {
  counter += 1;
  return `${prefix}${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function fromFrame(frame: Frame): Problem {
  const now = Date.now();
  return {
    id: newId(),
    title: frame.title,
    kindId: frame.id,
    issue: frame.issue,
    want: frame.want,
    knowns: frame.knowns.map((x) => ({ ...x })),
    steps: frame.steps.map((s) => ({ ...s, inputs: { ...s.inputs }, params: s.params && { ...s.params } })),
    rev: 1,
    hintsShown: 0,
    createdAt: now,
    updatedAt: now,
  };
}

export const STARTERS = ["recipe", "growth", "paint"];
