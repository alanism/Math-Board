import { describe, expect, it } from "vitest";
import { parseImport, exportBoard } from "./store";
import { FRAMES, fromFrame } from "./templates";
import type { Known, Problem } from "./types";
import { alreadyKept, amountText, backToOriginal, isTrial, keepComparison, locate, makeOriginal, requestFor, trials, tryAgain, withOriginals } from "./whatif";

const frame = (id: string): Problem => fromFrame(FRAMES.find((f) => f.id === id)!);
const set = (p: Problem, id: string, value: string): Problem => ({ ...p, knowns: p.knowns.map((k) => (k.id === id ? { ...k, value } : k)) });
const quoted = (issue: string, k: Known) => {
  const s = locate(issue, k);
  return s ? issue.slice(s.start, s.end) : null;
};

describe("original and trying", () => {
  it("a frame's numbers are its original, and pushing one is a what-if", () => {
    const p = frame("floor");
    expect(trials(p.knowns)).toEqual([]);
    const tried = set(p, "length", "4.0");
    expect(trials(tried.knowns).map((k) => k.id)).toEqual(["length"]);
    expect(tried.knowns.find((k) => k.id === "length")).toMatchObject({ value: "4.0", original: "3.6" });
  });

  it("the same number written another way isn't a what-if", () => {
    expect(isTrial({ id: "a", label: "a", value: "4.0", unit: "m", original: "4" })).toBe(false);
    expect(isTrial({ id: "a", label: "a", value: "0.75", unit: "", original: "3/4" })).toBe(false);
    expect(isTrial({ id: "a", label: "a", value: "", unit: "", original: "3" })).toBe(false); // blank: still needed, not a what-if
    expect(isTrial({ id: "a", label: "a", value: "3", unit: "", original: "" })).toBe(false); // filled in: nothing to compare with
    expect(isTrial({ id: "a", label: "a", value: "3", unit: "" })).toBe(false); // no original kept
  });

  it("back to original restores every number, or just one, in one change", () => {
    const p = set(set(frame("budget"), "rent", "1800"), "food", "600");
    expect(backToOriginal(p.knowns).map((k) => k.value)).toEqual(["4200", "1500", "650", "220", "380"]);
    expect(backToOriginal(p.knowns, "food").map((k) => k.value)).toEqual(["4200", "1800", "650", "220", "380"]);
  });

  it("older boards: the numbers on them become the original", () => {
    const [k] = withOriginals([{ id: "a", label: "a", value: "12", unit: "m" }]);
    expect(k.original).toBe("12");
    expect(withOriginals([{ id: "a", label: "a", value: "12", unit: "m", original: "10" }])[0].original).toBe("10");
  });

  it("amounts read the way people write them", () => {
    expect(amountText("1500", "$")).toBe("$1,500");
    expect(amountText("4.0", "m")).toBe("4.0 m");
    expect(amountText("10", "%")).toBe("10%");
    expect(amountText("2400000", "$")).toBe("$2,400,000");
    expect(amountText("", "m")).toBe("blank");
  });
});

describe("tracing a number to the words that gave it", () => {
  it("every starter frame's numbers are found in its words", () => {
    for (const f of FRAMES) {
      const p = fromFrame(f);
      for (const k of p.knowns) expect(locate(p.issue, k), `${f.id}.${k.id}`).not.toBeNull();
    }
  });

  it("the recipe's flour is the 300 g of flour, and the new size is cooking for 6", () => {
    const p = frame("recipe");
    expect(quoted(p.issue, p.knowns[0])).toBe("300 g of flour");
    expect(quoted(p.issue, p.knowns[2])).toBe("cooking for 6");
  });

  it("still traces the original while a different number is tried", () => {
    const p = set(frame("recipe"), "cooking_for", "10");
    expect(quoted(p.issue, p.knowns[2])).toBe("cooking for 6");
  });

  it("without quoted words: the one place the number appears, with its $ or its unit", () => {
    const issue = "Rent is $1,500 a month and the flat is 62 m² in all.";
    expect(quoted(issue, { id: "r", label: "rent", value: "1500", unit: "$" })).toBe("$1,500");
    expect(quoted(issue, { id: "a", label: "area", value: "62", unit: "m²" })).toBe("62 m²");
  });

  it("never guesses between two places with the same number", () => {
    const issue = "Ad A cost $120. Ad B cost $120.";
    expect(locate(issue, { id: "a", label: "a", value: "120", unit: "$" })).toBeNull();
    expect(quoted(issue, { id: "b", label: "b", value: "120", unit: "$", source: "Ad B cost $120" })).toBe("Ad B cost $120");
  });

  it("a number isn't found inside another: 5 m isn't the end of 2.5 m, 30 isn't the start of 300", () => {
    const issue = "The other part is 2.5 m wide; the first is 5 m long. It takes 300 g.";
    expect(quoted(issue, { id: "a", label: "a", value: "5", unit: "m" })).toBe("5 m");
    expect(locate(issue, { id: "b", label: "b", value: "30", unit: "g" })).toBeNull();
  });

  it("words edited so they no longer say it: found by the number, or not at all", () => {
    const p = frame("floor");
    const k = p.knowns[0]; // "3.6 m"
    expect(quoted("A floor 3.6 m long.", k)).toBe("3.6 m");
    expect(locate("A floor 5 m long.", k)).toBeNull();
  });
});

describe("making the tried numbers the original", () => {
  it("rewrites the words where they give the number", () => {
    const p = set(frame("budget"), "rent", "1800");
    const out = makeOriginal(p);
    expect(out.issue).toBe("We bring in $4,200 a month. Rent is $1,800, food $650, transport $220 and bills $380. What's left?");
    const rent = out.knowns.find((k) => k.id === "rent")!;
    expect(rent).toMatchObject({ value: "1800", original: "1800", source: "Rent is $1,800" });
    expect(trials(out.knowns)).toEqual([]);
  });

  it("keeps the words as they are when the number isn't written as a number", () => {
    const p = set(frame("paint"), "coats", "3");
    const out = makeOriginal(p);
    expect(out.issue).toBe(p.issue); // "Two coats"
    expect(out.knowns.find((k) => k.id === "coats")!.original).toBe("3");
  });

  it("one number only, when asked", () => {
    const p = set(set(frame("floor"), "length", "4.0"), "width", "3");
    const out = makeOriginal(p, "length");
    expect(out.issue).toBe("The office floor is 4.0 m by 2.8 m. Each box of planks covers 2.2 m².");
    expect(trials(out.knowns).map((k) => k.id)).toEqual(["width"]);
  });
});

describe("keeping a comparison", () => {
  it("keeps the board as tried; the original side is each known's original", () => {
    const p = set(frame("budget"), "rent", "1800");
    const c = keepComparison(p, "We can absorb it if food drops to $500.");
    expect(c.note).toBe("We can absorb it if food drops to $500.");
    expect(trials(c.knowns).map((k) => [k.label, k.original, k.value])).toEqual([["rent", "1500", "1800"]]);
    expect(requestFor("p1", "kept", backToOriginal(c.knowns), c.steps).knowns.rent.value).toBe("1500");
    expect(requestFor("p1", "kept", c.knowns, c.steps).knowns.rent.value).toBe("1800");
    expect(alreadyKept({ ...p, kept: [c] })).toBe(true);
    expect(alreadyKept({ ...set(p, "rent", "1900"), kept: [c] })).toBe(false);
  });

  it("try it again puts the kept numbers back on the board", () => {
    const p = frame("budget");
    const c = keepComparison(set(p, "rent", "1800"));
    expect(tryAgain(p.knowns, c).find((k) => k.id === "rent")!.value).toBe("1800");
  });

  it("travels in an export, with its reason, and comes back checked", () => {
    const p = set(frame("budget"), "rent", "1800");
    const withKept = { ...p, kept: [keepComparison(p, "keep it")] };
    const [back] = parseImport(JSON.stringify(exportBoard([withKept])));
    expect(back.kept).toHaveLength(1);
    expect(back.kept![0].note).toBe("keep it");
    expect(trials(back.kept![0].knowns)[0]).toMatchObject({ id: "rent", value: "1800", original: "1500" });
    expect(back.knowns.find((k) => k.id === "rent")).toMatchObject({ original: "1500", source: "Rent is $1,500" });
  });

  it("an imported board from before originals: its numbers become the original", () => {
    const p = frame("budget");
    const old = { ...p, knowns: p.knowns.map(({ original: _o, source: _s, ...k }) => k) };
    const [back] = parseImport(JSON.stringify(exportBoard([old as Problem])));
    expect(back.knowns.every((k) => k.original === k.value)).toBe(true);
  });
});
