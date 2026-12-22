// Questions answered by reading a picture, or that follow a familiar pattern, set themselves up.
// Every question and number here is made up for this file; none is from a real test.
import { beforeAll, describe, expect, it } from "vitest";
import { pyEngine } from "../test/pyodideEngine";
import { ASSESSMENT_URL, agrees, answersTest, choicesOf, correctAnswer, freshQuestionUrl, matchesTest, practised, toProblem } from "./results";
import { proposals, setUp } from "./setup";
import type { FromTest } from "./types";

const question = (text: string, correct: string, params?: Record<string, unknown>): FromTest => ({
  id: "s:1", test: "Made up", question: text, correct, missed: "blank", ...(params && { picture: { kind: "made_up_v1", alt: "", params } }),
});

let evaluate: Awaited<ReturnType<typeof pyEngine>>;
beforeAll(async () => {
  evaluate = await pyEngine();
}, 60_000);

const dots = (counts: number[], ...more: number[][]) => ({
  kind: "dot_plot", axis_title: "Length (in)", tick_labels: ["7", "", "7 1/2", "", "8", "", "8 1/2"], rows: [counts, ...more].map((c, i) => ({ label: `Set ${"AB"[i]}`, counts: c })),
});
const grid = (points: [string, number, number][]) => ({ kind: "coordinate_grid", points: points.map(([label, x, y]) => ({ label, x, y })) });

describe("a picture that says what to work out", () => {
  it.each<[string, string, Record<string, unknown>, string[]]>([
    ["How long is it between the two clocks, in minutes?", "47", { start_minutes: 8 * 60 + 35, end_minutes: 9 * 60 + 22 }, ["elapsed"]],
    ["How far past the hour is it, in minutes?", "55", { hour: 4, minutes: 55 }, ["read_scale"]],
    ["How much is in the beaker, in milliliters?", "1125", { volume_ml: 1125, capacity_ml: 1500, tick_ml: 125 }, ["read_scale"]],
    ["How big is the angle, in degrees?", "160", { angle_degrees: 160 }, ["read_scale"]],
    ["What decimal does point A show?", "6.4", { kind: "number_line", min: 6, max: 7, tick_count: 11, points: [{ label: "A", tick: 4 }] }, ["read_scale"]],
    ["What length does the dot show?", "7.75", dots([0, 0, 0, 1, 0, 0, 0]), ["read_scale"]],
    ["How many ropes are at least 7 3/4 inches long?", "7", dots([2, 1, 0, 3, 0, 4, 0]), ["count_where"]],
    ["How many ropes are longer than 7 3/4 inches?", "4", dots([2, 1, 0, 3, 0, 4, 0]), ["count_where"]],
    ["Which length happens most often?", "8.25", dots([2, 1, 0, 3, 0, 4, 0]), ["summary"]],
    ["How many inches longer is the longest rope than the shortest?", "1.25", dots([2, 1, 0, 3, 0, 4, 0]), ["summary"]],
    ["By how much is the mean of Set B greater than the mean of Set A?", "0.75", dots([1, 1, 1, 0, 0, 0, 0], [0, 0, 0, 1, 1, 1, 0]), ["summary", "summary", "subtract"]],
    ["What is the interquartile range?", "17", { groups: [{ label: "", min: 21, q1: 34, median: 47, q3: 51, max: 68 }] }, ["five_numbers"]],
    ["How many more votes did Plum get than Kiwi?", "29", { categories: [{ name: "Kiwi", count: 18 }, { name: "Plum", count: 47 }] }, ["subtract"]],
    ["How many students have a scooter?", "41", { cells: [[17, 24], [13, 22]], row_labels: ["Has a scooter", "No scooter"], col_labels: ["Walks to camp", "Rides a van"] }, ["two_way"]],
    ["How many students have a scooter and walk to camp?", "17", { cells: [[17, 24], [13, 22]], row_labels: ["Has a scooter", "No scooter"], col_labels: ["Walks to camp", "Rides a van"] }, ["two_way"]],
    ["In which quadrant is point K?", "2", grid([["K", -8, 3]]), ["quadrant"]],
    ["Point K is reflected across the y-axis to make point L. What is the x-coordinate of point L?", "8", grid([["K", -8, 3]]), ["move_point"]],
    ["Triangle KLM is translated 3 units left and 4 units up. What is the y-coordinate of vertex M?", "13", grid([["K", 1, 1], ["L", 2, 5], ["M", 6, 9]]), ["move_point"]],
    ["Points K and L are on the same line. How many units apart are they?", "17", grid([["K", -8, 3], ["L", 9, 3]]), ["distance"]],
    ["What is the x-intercept of the line?", "9", { curves: [{}], points: [{ x: 1, y: 16 }, { x: 4, y: 10 }] }, ["slope", "slope", "line_zero"]],
    ["What is the slope of the line?", "-2", { curves: [{}], points: [{ x: 1, y: 16 }, { x: 4, y: 10 }] }, ["slope"]],
    ["What number goes in place of ?", "91", { columns: [{ a: "4", b: "13" }, { a: "28", b: "?" }], row_labels: ["Tins", "Cups"] }, ["scale"]],
    ["Find the missing numerator.", "5", { fields: { base_numerator: null, base_denominator: 11, scaled_numerator: 35, scaled_denominator: 77 } }, ["scale"]],
    ["65% of a number is 91. What is the number?", "140", { whole_label: "Whole: ?", segments: [{ from: 0, to: 65, label: "65% = 91" }] }, ["whole_from"]],
    ["Trade the ones for tens: how many tens are there now?", "9", { tens: 7, ones: 26 }, ["place_value"]],
    ["How many more tiles must be added so the tiles show 0?", "14", { positive: 19, negative: 5 }, ["zero_pairs"]],
    ["How many figs are there?", "45", { tapes: [{ label: "figs", units: 5 }, { label: "nuts", units: 8 }], total_label: "Total: 117" }, ["ratio_share"]],
    ["How many marbles are in each bag?", "13", { bars: [{ label: "Marbles", segments: [{ label: "?" }, { label: "?" }, { label: "11" }] }], total_label: "37" }, ["subtract", "share"]],
    ["What is the measure of the third angle, in degrees?", "39", { kind: "triangle_angles", labels: { A: "44°", B: "97°", C: "?" } }, ["angles"]],
    ["The two angles form a straight line. What is the measure of the second angle, in degrees?", "131", { kind: "angle_lines", mode: "linear", labels: [{ text: "x + 12°" }, { text: "3x + 20°" }] }, ["angles"]],
    ["What is the volume of the whole solid, in cubic inches?", "498", { shape: "stepped", unit: "in", dims: { bottom_length: 11, bottom_height: 3, top_length: 5, top_height: 10, width: 6 } }, ["box", "box", "add"]],
    ["The spinner is fair. What is the probability that it lands on teal? Enter a decimal.", "0.375", { spinners: [{ sections: ["teal", "teal", "gray", "gray", "gray", "teal", "gray", "gray"] }] }, ["probability"]],
  ])("%s", async (text, correct, params, ops) => {
    const s = await setUp(question(text, correct, params), evaluate);
    expect(s?.steps.map((x) => x.op)).toEqual(ops);
  });

  it("shows the numbers it read, named, and never one the picture doesn't have", async () => {
    const s = await setUp(question("How much is in the beaker, in milliliters?", "1125", { volume_ml: 1125, capacity_ml: 1500, tick_ml: 125 }), evaluate);
    expect(s?.knowns.map((k) => `${k.label}: ${k.value}${k.unit}`)).toEqual(["at the bottom: 0ml", "at the top mark: 1500ml", "spaces from bottom to top: 12", "spaces filled: 9"]);
  });

  it("is dropped when it doesn't give the test's answer", async () => {
    expect(await setUp(question("How many ropes are at least 7 3/4 inches long?", "9", dots([2, 1, 0, 3, 0, 4, 0])), evaluate)).toBeNull();
    expect(await setUp(question("What is the average?", "7", { ...dots([2, 1, 0, 3, 0, 4, 0]), hidden_dots: 1 }), evaluate)).toBeNull();
  });

  it("takes anything a damaged file can hold", () => {
    const odd: unknown[] = [null, "x", -1, NaN, 1e300, [], {}, [null], [[1]], [{}], { a: 1 }];
    const keys = ["values", "rows", "cells", "row_labels", "col_labels", "points", "polygons", "curves", "columns", "marks", "bars", "tapes", "segments", "spinners", "labels", "dims", "groups", "categories", "coins", "bins", "items", "lines", "legs", "first", "second", "tick_labels", "tick_count", "capacity_ml", "tick_ml", "volume_ml", "min", "max", "headers", "parts", "prisms", "actual", "scale_label", "total_label"];
    const words = "How many units apart, in all, is the median volume area slope of the vertex? 1) 2  2) 3. Enter the number of your choice.";
    for (const v of odd) for (const w of odd) expect(() => proposals(question(words, "1", { ...Object.fromEntries(keys.map((k, i) => [k, i % 2 ? v : w])) }))).not.toThrow();
  });
});

describe("words that follow a pattern", () => {
  it.each<[string, string, string[] | undefined, string]>([
    ["The system is 3x + 4y = 59 and 6x − y = 28. What is y?", "10", undefined, "solve_system"],
    ["Plan A costs $83 plus $6 per hour. Plan B costs $19 plus $14 per hour. When do they cost the same?", "8", undefined, "solve_linear"],
    ["After a 35% raise, Uma earns $108 a day. What did Uma earn before the raise?", "80", undefined, "before_change"],
    ["After 35% off, a coat costs $91. What was the original price, in dollars?", "140", undefined, "before_change"],
    ["Expand 7(3x − 8) to the form ?x + ?. What is the constant term?", "-56", ["7(3x − 8)"], "simplify"],
    ["Expand 7(3x − 8) to the form ?x + ?. What is the coefficient of x?", "21", ["7(3x − 8)"], "simplify"],
    ["What does it cost when n = 13?", "144", ["cost = 9n + 27"], "evaluate_at"],
    ["What is the hourly rate, in dollars?", "17", ["3 h: $92", "9 h: $194"], "slope"],
    ["How many people ride in the last bus?", "13", ["People: 97", "Seats on each bus: 28"], "left_over"],
    ["Which of these is the least? Enter the number of your choice.", "3", ["6.5", "−2", "−11.25", "0"], "compare"],
    ["Which factored expression is equivalent to 6x² + 42x? 1) 6x(x − 7)  2) 6x(x + 7)  3) x(x + 42). Enter the number of your choice.", "2", undefined, "factor"],
    ["The graph shows y = 2x − 9. Which ordered pair is a solution of this equation? 1) (3, 3)  2) (−1, 7)  3) (5, 1). Enter the number of your choice.", "3", undefined, "check_rules"],
    ["Lee's work is shown. In which step does the first mistake appear? Enter the step number.", "2", ["14 × 3 = 42", "42 − 17 = 35", "35 ÷ 5 = 7"], "check_steps"],
  ])("%s", async (text, correct, lines, op) => {
    const s = await setUp(question(text, correct, lines && { kind: "card", lines }), evaluate);
    expect(s?.steps.at(-1)?.op).toBe(op);
  });
});

describe("the part of an answer a question asks for", () => {
  it("is what gets compared", () => {
    expect(matchesTest("(−4, 11)", "11", "What is the y-coordinate of K′?")).toBe(true);
    expect(matchesTest("(−4, 11)", "11", "What is the x-coordinate of K′?")).toBe(false);
    expect(matchesTest("9x − 14", "-14", "What is the constant term?")).toBe(true);
    expect(matchesTest("x + 3", "1", "What is the coefficient of x?")).toBe(true);
  });
  it("for a list of choices is the choice, never a number that happens to be its place", () => {
    const q = question("Which is the best estimate of 3 × 19? 1) 6  2) 60  3) 2. Enter the number of your choice.", "2");
    expect(choicesOf(q)).toEqual(["6", "60", "2"]);
    expect(agrees("60", q)).toBe(true);
    expect(agrees("2", q)).toBe(false);
    expect(choicesOf(question("Which? 1) 5(x + 1)  2) (x − 2) 3  3) x(x − 3). Enter the number of your choice.", "1"))).toEqual(["5(x + 1)", "(x − 2) 3", "x(x − 3)"]);
  });
});

describe("practice on a missed question", () => {
  it("links to the test it came from, with only the standard and the grade", () => {
    const q = { ...question("How long is it?", "47"), test: "Measurement & Data", standard: "3.MD.1", grade: 3, answered: "12" };
    expect(freshQuestionUrl(q)).toBe("https://uncommoncore.web.app/ucc-cognition-under-pressure-assessment-test/measurement-data/?standard=3.MD.1&grade=3");
    expect(freshQuestionUrl({ ...q, standard: undefined })).toMatch(/measurement-data\/\?grade=3$/);
    for (const test of ["Made Up", "constructor"]) expect(freshQuestionUrl({ ...q, test })).toBe(ASSESSMENT_URL);
  });

  const q = question("Which is the best estimate of 3 × 19? 1) 6  2) 60  3) 2. Enter the number of your choice.", "2");
  it("counts a choice by its number or its words, and shows it with both", () => {
    expect(answersTest("2", q)).toBe(true);
    expect(answersTest("60", q)).toBe(true);
    expect(answersTest("6", q)).toBe(false);
    expect(correctAnswer(q)).toBe("2) 60");
    const listed = { ...question("Which one?", "3"), choices: ["3", "9", "27"] };
    expect(correctAnswer(listed)).toBe("1) 3");
  });
  it("says how far it got, and leaves the test's record as it was", () => {
    const before = JSON.stringify(q);
    const p = toProblem(q, "p");
    expect(practised(p)).toBeNull();
    expect(practised({ ...p, revealed: true })).toBe("looked");
    expect(practised({ ...p, revealed: true, yourAnswer: "6" })).toBe("looked");
    expect(practised({ ...p, yourAnswer: "60" })).toBe("solved");
    expect(JSON.stringify(p.fromTest)).toBe(before);
    expect(p.fromTest?.missed).toBe("blank");
  });
});
