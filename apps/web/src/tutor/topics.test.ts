// The homework topics, from what the companion asks for to what the engine and the board do.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it } from "vitest";
import type { EngineRequest, EngineResponse } from "../engine/protocol";
import { sameAnswer } from "../model/plan";
import { pyEngine } from "../test/pyodideEngine";
import { Picture } from "../ui/Picture";
import { EDIT_BOARD, applyBoardEdits } from "./boardedit";
import { parseFrame } from "./frame";
import { allowedFrom, answerNumbers, guard, requestNumbers } from "./guard";
import { CALCULATE, DRAW_ON_BOARD, OPS, PARAMS, PROPOSE_FRAME, ROLES } from "./tools";
import { developerPrompt } from "./prompt";
import { voiceTools } from "../voice/tools";
import { toEngineRequest } from "./tutor";

const repo = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const golden = JSON.parse(readFileSync(join(repo, "packages/ucc-math/tests/fixtures/golden.json"), "utf8")) as { name: string; request: EngineRequest }[];

let evaluate: (req: EngineRequest) => Promise<EngineResponse>;
beforeAll(async () => {
  evaluate = await pyEngine();
}, 120_000);

const oneStep = (op: string, params: Record<string, string>) => ({ knowns: [], steps: [{ id: "s", op, label: "work it out", inputs: [], ...params }] });

describe("the companion and the engine agree on the operations", () => {
  // The engine's own table is the truth; this reads it from the source the wheel is built from.
  it("offers every operation with the engine's roles and settings", () => {
    const dir = join(repo, "packages/ucc-math/src/ucc_math");
    const table = new Map<string, { roles: string[]; params: string[] }>();
    for (const file of ["operations", "number_sense", "algebra", "shapes", "data", "relations", "reading", "patterns", "figures"]) {
      const source = readFileSync(join(dir, `${file}.py`), "utf8");
      for (const m of source.matchAll(/"(\w+)": \(\w+, \(([^)]*)\), \(([^)]*)\)\)/g)) {
        const names = (t: string) => [...t.matchAll(/"(\w+)"/g)].map((x) => x[1]);
        table.set(m[1], { roles: names(m[2]), params: names(m[3]) });
      }
    }
    expect([...table.keys()].sort()).toEqual(Object.keys(OPS).sort());
    for (const [op, t] of table) {
      expect(ROLES[op as keyof typeof ROLES], op).toEqual(t.roles);
      expect(PARAMS[op as keyof typeof PARAMS] ?? [], op).toEqual(t.params);
    }
  });

  it("tells every typed companion about them, without an overlong tool description", () => {
    for (const mode of ["ask", "hint", "start", "frame"] as const) expect(developerPrompt(mode)).toContain("read_scale(low, high, spaces, marks");
    for (const t of [CALCULATE, PROPOSE_FRAME, EDIT_BOARD, DRAW_ON_BOARD]) expect(t.function.description.length, t.function.name).toBeLessThanOrEqual(1024);
    expect(voiceTools(true)[0].description).toContain("read_scale(low, high, spaces, marks");
  });

  it("passes the settings through to the engine", async () => {
    const out = await evaluate(toEngineRequest(oneStep("solve_quadratic", { equation: "x² = 169", pick: "positive" })));
    expect(out.ok && out.answer.display).toBe("13");
  });
});

describe("a step that lacks its text is caught before it reaches the board", () => {
  it("in a proposed frame and in a board edit", () => {
    const frame = parseFrame({ title: "t", want: "x", knowns: [], steps: [{ id: "s", op: "factor", label: "factor it", inputs: [] }] });
    expect(frame).toEqual({ ok: false, reason: 'Step "s" needs expr.' });
    const edit = applyBoardEdits({ title: "", want: "", knowns: [], steps: [] }, [{ do: "set_step", id: "s", op: "solve_inequality", label: "solve it", inputs: [] }], []);
    expect(edit.errors[0]).toContain("needs equation");
  });
  it("but settings with a sensible default may be left out", () => {
    const board = { title: "", want: "", knowns: [{ id: "n", label: "n", value: "17", unit: "" }], steps: [] };
    expect(applyBoardEdits(board, [{ do: "set_step", id: "s", op: "root", label: "root", inputs: [{ role: "number", ref: "n" }] }], []).errors).toEqual([]);
  });
});

describe("numbers in the new settings are checked too", () => {
  it("counts every number the engine is given", () => {
    const req = toEngineRequest(oneStep("evaluate_at", { expr: "x² − 5x", at: "x = 31" }));
    expect(requestNumbers(req)).toContain("31");
  });
  it("reads a typographic minus", () => {
    expect(allowedFrom("x is −7")).toEqual(expect.arrayContaining(["-7", "7"]));
    expect(guard("It comes to −7.", ["-7"]).hidden).toEqual([]);
  });
  it("a hint hides the numbers of an answer in letters, but not the user's own or 'two numbers'", () => {
    const secret = answerNumbers("17x + 47", allowedFrom("3(x + 4) + 7(2x + 5)"));
    expect(secret).toEqual(["17", "47"]);
    const g = guard("Look for two numbers. The x pieces make 17x.", allowedFrom("3(x + 4) + 7(2x + 5)"), secret, 12);
    expect(g.leakedAnswer).toBe(true);
    expect(g.text).not.toContain("17");
    expect(guard("Look for two numbers and use the 4 and the 5.", allowedFrom("3(x + 4) + 7(2x + 5)"), secret, 12).leakedAnswer).toBe(false);
  });
});

describe("checking an answer that isn't one number", () => {
  it("accepts the same thing written the user's way, and doesn't call another form wrong", () => {
    expect(sameAnswer("17x+47", "17x + 47")).toBe(true);
    expect(sameAnswer("x^2 - 4", "x² - 4")).toBe(true);
    expect(sameAnswer("-13, 13", "x = 13 or x = -13")).toBe(true);
    expect(sameAnswer("5√7", "5√7 (about 13.229)")).toBe(true);
    expect(sameAnswer("47 + 17x", "17x + 47")).toBe(null);
    expect(sameAnswer("7", "8")).toBe(false);
  });
});

describe("pictures", () => {
  it("of the test-style methods keep the answer back until it's asked for", async () => {
    const kept = ["enough", "typical", "left_over", "before_change", "whole_from", "read_scale", "elapsed", "five_numbers", "two_way", "two_groups", "sequence", "growth", "angles", "find_height", "trig_ratio", "check_rules", "check_steps"];
    const seen = new Set<string>();
    for (const c of golden) {
      const op = c.request.steps[0].op;
      if (c.request.steps.length > 1 || !kept.includes(op)) continue;
      const out = await evaluate(c.request);
      if (!out.ok) throw new Error(out.error);
      const draw = (reveal: boolean) => renderToStaticMarkup(createElement(Picture, { data: out.steps[0].picture, reveal, title: "t" })).replace(/<title>.*?<\/title>/g, "").replace(/<[^>]+>/g, "|");
      const words = (svg: string) => svg.split("|").map((t) => t.trim()).filter(Boolean);
      const [before, after] = [words(draw(false)), words(draw(true))];
      if (op !== "angles") expect(before.some((t) => t.includes("?")), c.name).toBe(true); // an angle in letters shows its letters
      expect(after.join(" "), c.name).not.toBe(before.join(" "));
      if (!op.startsWith("check_")) expect(before.join(" ").split(/[^\w./]+/), c.name).not.toContain(out.answer.display.replace("−", "-").split(" ")[0].replace("$", ""));
      seen.add(op);
    }
    expect([...seen].sort()).toEqual([...kept].sort());
  });
  it("every golden example draws, and never prints NaN", async () => {
    for (const c of golden) {
      const out = await evaluate(c.request);
      if (!out.ok) throw new Error(`${c.name}: ${out.error}`);
      for (const s of out.steps)
        for (const reveal of [true, false]) {
          const svg = renderToStaticMarkup(createElement(Picture, { data: s.picture, reveal, title: s.label }));
          expect(svg, `${c.name} (${s.picture.type})`).toContain("<svg");
          expect(svg, `${c.name} (${s.picture.type})`).not.toMatch(/NaN|Infinity|undefined/);
        }
    }
  });
});
