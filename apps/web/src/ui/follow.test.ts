import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it } from "vitest";
import type { EngineOk, EngineRequest, EngineResponse } from "../engine/protocol";
import { pyEngine } from "../test/pyodideEngine";
import { sameAnswer, toRequest } from "../model/plan";
import { fromFrame, FRAMES } from "../model/templates";
import type { Problem } from "../model/types";
import { FollowPicture } from "./FollowPicture";
import { Picture } from "./Picture";
import { freeId } from "./PlanEditor";

const k = (id: string, label: string, value: string, unit: string) => ({ id, label, value, unit });
const coat: Problem = {
  ...fromFrame(FRAMES[0]),
  id: "coat",
  knowns: [k("price", "price", "80", "$"), k("cut", "discount", "25", "%"), k("tax", "tax", "5", "%"), k("have", "cash", "62.5", "$")],
  steps: [
    { id: "off", op: "percent_of", label: "Money off", inputs: { whole: "price", percent: "cut" } },
    { id: "sale", op: "subtract", label: "Sale price", inputs: { whole: "price", part: "off" } },
    { id: "taxed", op: "percent_of", label: "Tax", inputs: { whole: "sale", percent: "tax" } },
    { id: "pay", op: "add", label: "To pay", inputs: { parts: ["sale", "taxed"] } },
    { id: "buy", op: "enough", label: "Is the cash enough", inputs: { have: "have", need: "pay" } },
  ],
};

let evaluate: (r: EngineRequest) => Promise<EngineResponse>;
beforeAll(async () => {
  evaluate = await pyEngine();
});

async function work(p: Problem): Promise<EngineOk> {
  const out = await evaluate(toRequest(p));
  if (!out.ok) throw new Error(out.error);
  return out;
}
const words = (svg: string) => svg.replace(/<title>.*?<\/title>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const page = (out: EngineOk, opened: number) =>
  words(
    renderToStaticMarkup(
      createElement(FollowPicture, {
        problemId: "coat", plan: coat.steps, steps: out.steps, waiting: new Map(), waitsFor: () => "", opened, onOpen: () => {},
        picture: (s, open) => createElement(Picture, { data: s.picture, reveal: open, title: s.label }),
      }),
    ),
  );

describe("following the picture a step at a time", () => {
  it("never shows what a step comes to before it's opened, there or carried into a later one", async () => {
    const out = await work(coat);
    const results = out.steps.map((s) => s.result.display);
    expect(results).toEqual(["$20", "$60", "$3", "$63", "No, $0.50 short"]);
    for (let opened = 0; opened <= results.length; opened++) {
      const seen = page(out, opened);
      results.forEach((r, i) => {
        const there = new RegExp(`${r.replace(/[$.]/g, "\\$&")}(?![\\d.])`).test(seen);
        expect(there, `${r} with ${opened} opened`).toBe(i < opened);
      });
    }
  });

  it("says where a carried number came from, and how to check each step", async () => {
    const seen = page(await work(coat), 5);
    expect(seen).toContain("$20 from step 1");
    expect(seen).toContain("$63 from step 4");
    expect(seen.match(/Check it another way/g)).toHaveLength(5);
  });

  it("doesn't draw a row of packs that could be counted", async () => {
    const lawn: Problem = { ...coat, knowns: [k("n", "lawn", "130", "m²"), k("p", "one bag", "30", "m²")], steps: [{ id: "s", op: "round_up_packs", label: "Bags", inputs: { need: "n", per_pack: "p" } }] };
    const { picture } = (await work(lawn)).steps[0];
    const boxes = (reveal: boolean) => renderToStaticMarkup(createElement(Picture, { data: picture, reveal, title: "t" })).match(/<rect/g)!.length;
    expect([boxes(false), boxes(true)]).toEqual([1, 5]);
  });

  it("a name for something new never clashes with one in use", () => {
    expect(freeId({ knowns: [k("n1", "", "", ""), k("n3", "", "", "")], steps: [] }, "n")).toBe("n2");
  });
});

describe("answers in words", () => {
  it.each([
    // the engine's answer, its unit, what was typed, right?
    ["0.5", "$", "50 cents short", true],
    ["0.5", "$", "50¢", true],
    ["0.5", "$", "$0.50 short", true],
    ["0.5", "$", "50", false],
    ["-0.5", "$", "50 cents short", true],
    ["5", "bags", "I need 5 bags", true],
    ["5", "bags", "4 bags", false],
    ["1.5", "hours", "90 minutes", null], // right in another unit: not for us to call wrong
    ["13", "$", "x^2", null],
    ["No, $0.50 short", "", "No", true],
    ["No, $0.50 short", "", "no, 50 cents short", true],
    ["No, $0.50 short", "", "50 cents short", true],
    ["No, $0.50 short", "", "They can't", true],
    ["No, $0.50 short", "", "No, it costs $63", null],
    ["No, $0.50 short", "", "no, 40 cents short", false],
    ["No, $0.50 short", "", "yes", false],
    ["No, $0.50 short", "", "0.5", null],
    ["Yes, with 0.5 m left", "", "yes, 0.5 m left", true],
    ["Yes, with 0.5 m left", "", "not enough", false],
    ["Yes, exactly enough", "", "yes exactly", true],
  ] as const)("%s %s: %s", (engine, unit, typed, right) => {
    expect(sameAnswer(typed, engine, unit)).toBe(right);
  });
});
