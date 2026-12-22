// Results files here are made up. Real test questions never go in this repository.
import { beforeAll, describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { pyEngine } from "../test/pyodideEngine";
import { contextBlock } from "../tutor/prompt";
import { drawTestPicture } from "../ui/TestPicture";
import { isResults, matchesTest, readResults, ResultsError, sanitizeFromTest, toProblem, withSitting } from "./results";
import { proposals, setUp } from "./setup";
import { exportBoard, parseImport } from "./store";
import type { FromTest } from "./types";

const event = (n: number, over: Record<string, unknown> = {}) => ({
  item_index: n,
  hidden_grade_level: 4,
  question: "Compute 123.5 + 0.75.",
  correct_answer: 124.25,
  selected_answer: "131",
  was_correct: false,
  ledger_decision: { standard_code: "5.NBT.7" },
  stimulus: { lineage: { representation_id: "expression_card_v1", alt_text: "A sum on a card.", render_params: { kind: "card", heading: "Add", lines: ["123.5 + 0.75 = ?"] } } },
  ...over,
});
const file = (events: unknown[], over: Record<string, unknown> = {}) => ({
  schema_version: "1.3",
  assessment: { name: "UCC Assessment Lab: Made Up", domain: "math", subdomain: "Made Up" },
  student: { name: "Zebedee Quill", learner_uuid: "uuid-zebedee" },
  session: { session_id: "s1", ended_at: "2026-03-04T10:00:00Z" },
  events,
  ...over,
});
const question = (q: string, correct: string, picture?: FromTest["picture"]): FromTest => ({ id: "t:1", test: "Made Up", question: q, correct, missed: "blank", picture });

describe("reading a results file", () => {
  it("keeps the missed questions, with why each was missed", () => {
    const s = readResults(JSON.stringify(file([event(1), event(2, { was_correct: true }), event(3, { selected_answer: null, timer_expired: true }), event(4, { selected_answer: "" })])));
    expect([s.test, s.total, s.correct]).toEqual(["Made Up", 4, 1]);
    expect(s.missed.map((q) => [q.id, q.missed, q.answered])).toEqual([["s1:1", "wrong", "131"], ["s1:3", "time", undefined], ["s1:4", "blank", undefined]]);
    expect(s.missed[0]).toMatchObject({ correct: "124.25", grade: 4, standard: "5.NBT.7", picture: { kind: "expression_card_v1" } });
  });

  it("never keeps the learner's name or id", () => {
    expect(JSON.stringify(readResults(JSON.stringify(file([event(1)]))))).not.toMatch(/zebedee/i);
  });

  it("reads the text export too", () => {
    const text = `RESULTS\nMACHINE-READABLE JSON\n\`\`\`json\n${JSON.stringify(file([event(1)]))}\n\`\`\`\n`;
    expect(isResults(text)).toBe(true);
    expect(readResults(text).missed).toHaveLength(1);
  });

  it("says plainly what it can't use", () => {
    expect(() => readResults("hello")).toThrow(ResultsError);
    expect(() => readResults(JSON.stringify(exportBoard([])))).toThrow(/isn't a results file/);
    expect(() => readResults(JSON.stringify(file([event(1)], { assessment: { domain: "reading" } })))).toThrow(/reading test/);
    expect(isResults(JSON.stringify(exportBoard([])))).toBe(false);
  });

  it("survives a damaged file", () => {
    const s = readResults(JSON.stringify(file([null, 7, {}, event(1, { choices: "x", stimulus: 3, ledger_decision: [] }), event(2, { stimulus: { lineage: { representation_id: "x", render_params: { big: "9".repeat(30_000) } } } })])));
    expect(s.missed).toHaveLength(2);
    expect(s.missed.every((q) => !q.picture)).toBe(true);
  });

  it("replaces a sitting brought in again", () => {
    const s = readResults(JSON.stringify(file([event(1)])));
    expect(withSitting(withSitting([], s), s)).toHaveLength(1);
  });
});

describe("a missed question on the board", () => {
  it("carries the question through export and import", () => {
    const [q] = readResults(JSON.stringify(file([event(1, { choices: ["124.25", "131"] })]))).missed;
    const p = toProblem(q, "p1");
    expect(p.issue).toBe("Compute 123.5 + 0.75.\n1) 124.25\n2) 131");
    expect(parseImport(JSON.stringify(exportBoard([p])))[0].fromTest).toEqual(q);
    expect(sanitizeFromTest({ question: 5 })).toBeUndefined();
    expect(sanitizeFromTest("x")).toBeUndefined();
  });

  it("compares answers the way the test wrote them", () => {
    expect(matchesTest("1/3", "0.3333333333333333", "")).toBe(true);
    expect(matchesTest("0.33", "0.3333333333333333", "")).toBe(true);
    expect(matchesTest("0.3", "0.3333333333333333", "")).toBe(false);
    expect(matchesTest("33.4933", "33.49", "Round to the nearest hundredth.")).toBe(true);
    expect(matchesTest("33.4933", "33.49", "")).toBe(false);
    expect(matchesTest("7", "8", "Round it.")).toBe(false);
  });

  it("tells the companion what was answered, and the right answer only when checking", () => {
    const p = toProblem(readResults(JSON.stringify(file([event(1)]))).missed[0], "p1");
    const share = { issue: true, knowns: true, drawing: false };
    expect(contextBlock(p, share)).toMatch(/answered "131", which was marked wrong/);
    expect(contextBlock(p, share)).not.toContain("124.25");
    expect(contextBlock(p, share, undefined, true)).toContain("124.25");
    expect(contextBlock(p, { ...share, issue: false })).not.toContain("131");
  });
});

describe("setting a question up without a companion", () => {
  let evaluate: Awaited<ReturnType<typeof pyEngine>>;
  beforeAll(async () => {
    evaluate = await pyEngine();
  }, 60_000);

  it.each([
    ["Compute 123.5 + 0.75.", "124.25", "arithmetic"],
    ["What is 5/7 ÷ 2? Enter a fraction.", "0.35714285714285715", "arithmetic"],
    ["Which number makes this true? 31 = ? + 14", "17", "solve_linear"],
    ["Solve for x: 11x = 4x − 91.", "-13", "solve_linear"],
    ["f(x) = x² − 7x + 1. What is f(9)?", "19", "evaluate_at"],
  ])("%s", async (q, correct, op) => {
    expect((await setUp(question(q, correct), evaluate))?.steps[0].op).toBe(op);
  });

  it("reads sizes off a figure", async () => {
    const box = { kind: "prism_x_v1", alt: "", params: { length: 9, width: 8, height: 11 } };
    const s = await setUp(question("What is the volume of this prism?", "792", box), evaluate);
    expect(s?.knowns.map((k) => k.value)).toEqual(["9", "8", "11"]);
  });

  it("offers nothing when the engine doesn't get the test's answer, or the words don't say", async () => {
    expect(await setUp(question("Compute 123.5 + 0.75.", "99"), evaluate)).toBeNull();
    expect(proposals(question("Which is the best estimate? Enter the number of your choice.", "2", { kind: "x", alt: "", params: { items: ["19 × 5", "21 × 7"] } }))).toEqual([]);
  });
});

describe("the question's picture", () => {
  const draw = (kind: string, params: Record<string, unknown>) => {
    const el = drawTestPicture({ kind, params, alt: "A picture" });
    return el ? renderToStaticMarkup(el) : null;
  };

  it("draws from the data and leaves what's asked as a question mark", () => {
    expect(draw("x_v1", { kind: "tape", bars: [{ label: "Beads", segments: [{ label: "17", units: 17 }, { label: "?", units: 24 }] }], total_label: "41" })).toMatch(/>17<.*>\?<.*>41</);
    expect(draw("fraction_bar", { fields: { base_numerator: 5, base_denominator: 8, scaled_numerator: null, scaled_denominator: 24 } })).toContain(">?/24<");
  });

  it("gives up quietly on data it doesn't know or can't trust", () => {
    expect(draw("something_new_v9", { a: 1 })).toBeNull();
    expect(draw("constructor", { kind: "constructor" })).toBeNull();
    for (const params of [{}, { kind: "graph" }, { kind: "graph", x_max: -1, y_max: 0 }, { kind: "array", rows: 1e9, cols: 1e9 }, { kind: "histogram", bins: [{ count: "9" }] }, { kind: "polygon", dims: { base: 0, height: 4 } }, { kind: "number_line", min: 0, max: 1e12, step: 1e-9 }]) {
      const svg = draw("tiling_grid_2d_v1", params);
      expect(svg ?? "").not.toMatch(/NaN|Infinity|undefined/);
      expect((svg ?? "").length).toBeLessThan(200_000);
    }
  });
});
