import { beforeAll, describe, expect, it } from "vitest";
import { pyEngine } from "../test/pyodideEngine";
import { toRequest } from "./plan";
import { EXAMPLES, readTyped, setUpTyped } from "./typed";
import type { Problem } from "./types";

let evaluate: Awaited<ReturnType<typeof pyEngine>>;
beforeAll(async () => {
  evaluate = await pyEngine();
}, 60_000);
const answer = async (t: string) => {
  const s = await setUpTyped(t, evaluate);
  if (!s) return null;
  const r = await evaluate(toRequest({ ...s, id: "t", rev: 0 } as Problem));
  return r.ok ? r.answer.display : null;
};

describe("typed math is set up without a companion", () => {
  it.each([
    ["15% of 80", "12"],
    ["What is 15% of $80?", "$12"],
    ["25% off $60", "$45"],
    ["$60 with 25% off", "$45"],
    ["20% tip on $45", "$54"],
    ["$45 plus 20% tip", "$54"],
    ["12 is what percent of 48?", "25%"],
    ["what percent of 48 is 12", "25%"],
    ["percent change from 40 to 50", "25%"],
    ["3 1/2 ÷ 1/4", "14"],
    ["3/4 + 2/3 =", "17/12 (1 5/12)"],
    ["6 x 7", "42"],
    ["12 times 3 plus 4", "40"],
    ["2 + 3 × 4 = ?", "14"],
    ["-3^2", "-9"],
    ["5 in to cm", "12.7 cm"],
    ["3x + 5 = 20", "5"],
    ["solve for y: 4y - 2 = 10", "3"],
    ["7 + ? = 12", "5"],
    ["x^2 = 49", "x = 7 or x = −7"],
    ["2x + 1 > 9", "x > 4"],
    ["x + y = 10 and x - y = 2", "x = 6, y = 4"],
    ["simplify 2(x + 3) + 4x", "6x + 6"],
    ["factor 6x + 18", "6(x + 3)"],
    ["4n + 7 when n = 3", "19"],
    ["2.5 kg in g", "2,500 g"],
    ["how many cm in 2 m", "200 cm"],
    ["300 g for 4 people, how much for 6?", "450 g"],
    ["split $84 between 4 people", "$21"],
    ["round 3.456 to the nearest tenth", "3.5"],
    ["square root of 81", "9"],
    ["cube root of 27", "3"],
    ["3/8 as a decimal", "0.375"],
    ["average of 4, 8, 15", "9"],
    ["median of 4, 8 and 15", "8"],
    ["area of a rectangle 4 by 5 m", "20 m²"],
    ["area of a triangle with base 6 cm and height 4 cm", "12 cm²"],
    ["area of a circle, radius 5 cm, use pi = 3.14", "78.5 cm²"],
    ["circumference of a circle with diameter 10 cm, using π = 3.14", "31.4 cm"],
    ["volume of a box 2 by 3 by 4 ft", "24 ft³"],
    ["slope through (1, 2) and (3, 8)", "3"],
  ])("%s", async (text, want) => {
    expect((await answer(text))?.replace(/^about /, "")).toBe(want);
  });

  it("sets up every example it shows", async () => {
    for (const e of EXAMPLES) expect(await answer(e), e).not.toBeNull();
  });

  it("offers nothing for a story, a half sentence or plain words", () => {
    for (const t of [
      "", "hello", "7", "2026", "2026-12-22", "555-0142", "call 555-1234 after 5", "We need 3 cans of paint", "I have 15% of 80 people coming, how many chairs?",
      "Two trains leave at 5 and 6", "a = b", "x", "half of 30 and then some", "area of a circle", "from 5 to 7", "25% off", "is it = to 5 apples", "9/11 memorial",
    ]) expect(readTyped(t), t).toEqual([]);
  });

  it("points each number back to the words that gave it", () => {
    expect(readTyped("25% off $60")[0].knowns.map((k) => [k.value, k.unit, k.source])).toEqual([["60", "$", "$60"], ["25", "%", "25%"]]);
  });

  it("stays quick on hostile text", () => {
    const t0 = performance.now();
    for (const t of ["1 ".repeat(150), "1,".repeat(150), "average of " + "1 a, ".repeat(55), "a".repeat(300), "(".repeat(300), "1 1/1".repeat(60)]) readTyped(t);
    expect(performance.now() - t0).toBeLessThan(500);
  });
});
