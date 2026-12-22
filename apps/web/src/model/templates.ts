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
  sources: Record<string, string>; // known id → the words in the issue that give it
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
    want: "Flour for the new number of servings",
    knowns: [
      k("flour", "flour in the recipe", "300", "g", "the amount to scale"),
      k("serves", "recipe serves", "4", "servings", "the size it was written for"),
      k("cooking_for", "cooking for", "6", "servings", "the size you want"),
    ],
    sources: { flour: "300 g of flour", serves: "makes 4 servings", cooking_for: "cooking for 6" },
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
    sources: { before: "40 last year", after: "50 this year" },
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
    sources: { around: "4 m by 3 m", height: "2.5 m walls", openings: "about 4 m²", coats: "Two coats", can: "covers 10 m²" },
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
    sources: { room: "240 cm across", sofa: "90 cm", shelf: "60 cm" },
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
    sources: { spend: "$120", orders: "16 orders" },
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
    sources: { tea: "18.8 L", margin: "10% extra", pack: "1 L packs" },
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
    sources: { length: "3.6 m", width: "2.8 m", box: "covers 2.2 m²" },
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
    sources: { pizzas: "3 pizzas", friends: "4 friends" },
    steps: [{ id: "answer", op: "share", label: "Pizza per friend", inputs: { total: "pizzas", by: "friends" } }],
  },
  {
    id: "l-floor",
    name: "Floor an L-shaped room",
    family: "Home",
    question: "Cut the L into two rectangles, add them, then count boxes.",
    title: "Flooring for the L-shaped den",
    issue: "The den is L-shaped: one part is 5 m by 3 m, the other is 2 m by 2.5 m. A box of flooring covers 2.2 m².",
    want: "Boxes of flooring",
    knowns: [
      k("a_len", "big part length", "5", "m"),
      k("a_wid", "big part width", "3", "m"),
      k("b_len", "small part length", "2", "m"),
      k("b_wid", "small part width", "2.5", "m"),
      k("box", "one box covers", "2.2", "m²"),
    ],
    sources: { a_len: "5 m", a_wid: "3 m", b_len: "2 m", b_wid: "2.5 m", box: "covers 2.2 m²" },
    steps: [
      { id: "big", op: "rectangle_area", label: "The big rectangle", inputs: { length: "a_len", width: "a_wid" } },
      { id: "small", op: "rectangle_area", label: "The small rectangle", inputs: { length: "b_len", width: "b_wid" } },
      { id: "floor", op: "add", label: "The whole floor", inputs: { parts: ["big", "small"] } },
      { id: "answer", op: "round_up_packs", label: "Boxes to buy", inputs: { need: "floor", per_pack: "box" }, params: { pack: "boxes" } },
    ],
  },
  {
    id: "budget",
    name: "Monthly budget",
    family: "Money",
    question: "Put the bills end to end, then see what's left of the income.",
    title: "What's left this month",
    issue: "We bring in $4,200 a month. Rent is $1,500, food $650, transport $220 and bills $380. What's left?",
    want: "Money left each month",
    knowns: [
      k("income", "income", "4200", "$"),
      k("rent", "rent", "1500", "$"),
      k("food", "food", "650", "$"),
      k("transport", "transport", "220", "$"),
      k("bills", "bills", "380", "$"),
    ],
    sources: { income: "$4,200", rent: "Rent is $1,500", food: "food $650", transport: "transport $220", bills: "bills $380" },
    steps: [
      { id: "spend", op: "add", label: "Everything going out", inputs: { parts: ["rent", "food", "transport", "bills"] } },
      { id: "answer", op: "subtract", label: "Left over", inputs: { whole: "income", part: "spend" } },
    ],
  },
  {
    id: "cost-per-use",
    name: "Cost per use",
    family: "Money",
    question: "Spread the price over every time you use it.",
    title: "Are the good boots worth it?",
    issue: "Boots cost $120 and I'll wear them about 80 times a year. What does each wear cost?",
    want: "Cost of one wear",
    knowns: [k("price", "price", "120", "$"), k("uses", "times worn", "80", "wears")],
    sources: { price: "$120", uses: "80 times a year" },
    steps: [{ id: "answer", op: "share", label: "Price per wear", inputs: { total: "price", by: "uses" } }],
  },
  {
    id: "bulk",
    name: "Bulk or sale?",
    family: "Money",
    question: "Bring both to the price of one, then compare.",
    title: "Bulk pack or sale pack",
    issue: "A bulk pack is 24 cans for $18. The sale pack is 6 cans for $4.80. Which is cheaper per can, and by how much?",
    want: "Difference per can",
    knowns: [
      k("bulk_price", "bulk pack price", "18", "$"),
      k("bulk_count", "cans in bulk pack", "24", "cans"),
      k("sale_price", "sale pack price", "4.80", "$"),
      k("sale_count", "cans in sale pack", "6", "cans"),
    ],
    sources: { bulk_price: "$18", bulk_count: "24 cans", sale_price: "$4.80", sale_count: "6 cans" },
    steps: [
      { id: "bulk_each", op: "share", label: "One can, bulk", inputs: { total: "bulk_price", by: "bulk_count" } },
      { id: "sale_each", op: "share", label: "One can, sale", inputs: { total: "sale_price", by: "sale_count" } },
      { id: "answer", op: "subtract", label: "How much more the sale can costs", inputs: { whole: "sale_each", part: "bulk_each" } },
    ],
  },
  {
    id: "per-person",
    name: "Per-person figure",
    family: "Work",
    question: "Share a big total across everyone it serves.",
    title: "Parks spending per resident",
    issue: "My article says the council will spend $2,400,000 on parks for 12,000 residents. Is \"$200 per resident\" right?",
    want: "Spending per resident",
    knowns: [k("spend", "parks budget", "2400000", "$"), k("people", "residents", "12000", "residents")],
    sources: { spend: "$2,400,000", people: "12,000 residents" },
    steps: [{ id: "answer", op: "share", label: "Budget per resident", inputs: { total: "spend", by: "people" } }],
  },
  {
    id: "margin",
    name: "Price margin",
    family: "Work",
    question: "Profit first, then compare it with the price.",
    title: "Margin on the mug",
    issue: "A mug costs us $12 to make and sells for $20. What is our margin?",
    want: "Margin as a percentage of the price",
    knowns: [k("price", "selling price", "20", "$"), k("cost", "cost to make", "12", "$")],
    sources: { price: "sells for $20", cost: "$12 to make" },
    steps: [
      { id: "profit", op: "subtract", label: "Profit on one mug", inputs: { whole: "price", part: "cost" } },
      { id: "answer", op: "as_percent", label: "Profit as a share of the price", inputs: { part: "profit", whole: "price" } },
    ],
  },
  {
    id: "ad-compare",
    name: "Which ad works better?",
    family: "Work",
    question: "Bring both ads to the cost of one order.",
    title: "Ad A or ad B",
    issue: "Ad A cost $120 and brought 12 orders. Ad B cost $120 and brought 16 orders. How much cheaper is an order from ad B?",
    want: "Saving per order with ad B",
    knowns: [
      k("a_spend", "ad A spend", "120", "$"),
      k("a_orders", "ad A orders", "12", "orders"),
      k("b_spend", "ad B spend", "120", "$"),
      k("b_orders", "ad B orders", "16", "orders"),
    ],
    sources: { a_spend: "Ad A cost $120", a_orders: "brought 12 orders", b_spend: "Ad B cost $120", b_orders: "brought 16 orders" },
    steps: [
      { id: "a_each", op: "share", label: "One order from ad A", inputs: { total: "a_spend", by: "a_orders" } },
      { id: "b_each", op: "share", label: "One order from ad B", inputs: { total: "b_spend", by: "b_orders" } },
      { id: "answer", op: "subtract", label: "Saving per order", inputs: { whole: "a_each", part: "b_each" } },
    ],
  },
  {
    id: "reading",
    name: "How many days?",
    family: "Family",
    question: "How many times does a day's reading fit into the book?",
    title: "Homework: finishing the book",
    issue: "The book has 360 pages. If we read 24 pages a day, how many days will it take?",
    want: "Days to finish",
    knowns: [k("book", "pages in the book", "360", "pages"), k("daily", "pages a day", "24", "pages")],
    sources: { book: "360 pages", daily: "24 pages a day" },
    steps: [{ id: "answer", op: "share", label: "Days of reading", inputs: { total: "book", by: "daily" } }],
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
    // The frame's numbers are what its words give: the original, each traced to its words.
    knowns: frame.knowns.map((x) => ({ ...x, original: x.value, source: frame.sources[x.id] })),
    steps: frame.steps.map((s) => ({ ...s, inputs: { ...s.inputs }, params: s.params && { ...s.params } })),
    rev: 1,
    hintsShown: 0,
    createdAt: now,
    updatedAt: now,
  };
}

export const STARTERS = ["recipe", "growth", "paint"];
