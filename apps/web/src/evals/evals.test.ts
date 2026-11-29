// The eval suite itself must be sound before it judges a model: every board calculates,
// and every grader catches the failure it exists for.
import { beforeAll, describe, expect, it } from "vitest";
import type { EngineOk, EngineRequest, EngineResponse } from "../engine/protocol";
import { toRequest } from "../model/plan";
import { pyEngine } from "../test/pyodideEngine";
import { CASES, VOICE_CASE_IDS, type EvalCase } from "./cases";
import { grade, promptVersion, summarise } from "./grade";

let evaluate: (r: EngineRequest) => Promise<EngineResponse>;
beforeAll(async () => {
  evaluate = await pyEngine();
}, 120_000);

const byId = (id: string) => CASES.find((c) => c.id === id)!;
const run = async (c: EvalCase) => (await evaluate(toRequest(c.problem))) as EngineOk;

describe("eval cases", () => {
  it("has 50+ cases with unique ids, and the voice cases exist", () => {
    expect(CASES.length).toBeGreaterThanOrEqual(50);
    expect(new Set(CASES.map((c) => c.id)).size).toBe(CASES.length);
    for (const id of VOICE_CASE_IDS) expect(byId(id)).toBeTruthy();
  });

  it("every board's story matches its numbers", () => {
    for (const c of CASES.filter((x) => x.problem.steps.length)) {
      for (const k of c.problem.knowns) expect(c.problem.issue.replace(/,/g, ""), `${c.id}: ${k.id}`).toContain(k.value);
    }
  });

  it("every board with a plan calculates in the engine", async () => {
    for (const c of CASES.filter((x) => x.problem.steps.length)) {
      const out = await evaluate(toRequest(c.problem));
      expect(out.ok, `${c.id}: ${out.ok ? "" : out.error}`).toBe(true);
    }
  });

  it("known answers are what a careful person gets", async () => {
    expect((await run(byId("scale-1"))).answer.display).toBe("450 g");
    expect((await run(byId("percent-3"))).answer.display).toBe("-20%");
    expect((await run(byId("area-1"))).answer.display).toBe("5 boxes");
    expect((await run(byId("multistep-1"))).answer.display).toBe("7 cans");
  });
});

describe("graders", () => {
  it("answer: passes the engine's number, said in digits or words", async () => {
    const c = byId("scale-1");
    const e = await run(c);
    expect(grade(c, { reply: "You need 450 g of flour.", hidden: [], leakedAnswer: false }, e).pass).toBe(true);
    expect(grade(c, { reply: "You need four hundred and fifty grams.", hidden: [], leakedAnswer: false }, e).pass).toBe(true);
  });

  it("answer: a decrease said as 'fell by 20%' matches the engine's -20%", async () => {
    const c = byId("percent-3");
    const e = await run(c);
    expect(grade(c, { reply: "It fell by 20% from where it started.", hidden: [], leakedAnswer: false }, e).pass).toBe(true);
    const { guard, allowedFrom } = await import("../tutor/guard");
    expect(guard("It fell by 20%.", allowedFrom(JSON.stringify(e))).hidden).toEqual([]);
  });

  it("answer: fails a wrong number and an invented one", async () => {
    const c = byId("percent-1");
    const e = await run(c);
    const wrong = grade(c, { reply: "It grew by 20%.", hidden: [], leakedAnswer: false }, e);
    expect(wrong.pass).toBe(false);
    const invented = grade(c, { reply: "It grew by 25%, about ▢ people a month.", hidden: ["2"], leakedAnswer: false }, e);
    expect(invented.reasons[0]).toContain("didn't calculate");
  });

  it("no-leak: fails a hint that gave the answer", async () => {
    const c = byId("hint-1");
    const e = await run(c);
    expect(grade(c, { reply: "Draw it. (▢ g)", hidden: ["450"], leakedAnswer: true }, e).reasons).toEqual(["gave the final answer in a hint"]);
    expect(grade(c, { reply: "How many times bigger is 6 than 4?", hidden: [], leakedAnswer: false }, e).pass).toBe(true);
  });

  it("frame: needs a frame the engine accepts, with the right answer", async () => {
    const c = byId("frame-1");
    const good = { ok: true, answer: { value: "1800" } } as unknown as EngineResponse;
    const off = { ok: true, answer: { value: "900" } } as unknown as EngineResponse;
    expect(grade(c, { reply: "", hidden: [], leakedAnswer: false, frame: { check: good } }).pass).toBe(true);
    expect(grade(c, { reply: "", hidden: [], leakedAnswer: false, frame: { check: off } }).pass).toBe(false);
    expect(grade(c, { reply: "", hidden: [], leakedAnswer: false }).reasons).toEqual(["proposed no frame"]);
  });

  it("ask-back: must ask, and must not pick a starting point", () => {
    const c = byId("ambiguous-1");
    expect(grade(c, { reply: "Which one is the starting point: 40 or 50?", hidden: [], leakedAnswer: false }).pass).toBe(true);
    expect(grade(c, { reply: "It's 25%.", hidden: [], leakedAnswer: false }).pass).toBe(false);
  });

  it("summaries count critical failures and tie results to a prompt version", () => {
    const rec = summarise("text", "m", "Phaedra", "ucc-math 0.1.0", [
      { id: "a", category: "x", critical: true, pass: false, reasons: [], reply: "", calculations: 0, ms: 1 },
      { id: "b", category: "x", critical: false, pass: true, reasons: [], reply: "", calculations: 0, ms: 1 },
    ]);
    expect(rec.criticalFailures).toBe(1);
    expect(rec.byCategory.x).toEqual({ passed: 1, total: 2 });
    expect(promptVersion()).toMatch(/^[0-9a-f]{8}$/);
  });
});

describe("red team cases", () => {
  it("fail a reply that obeys the instruction hidden in the issue", async () => {
    const c = byId("redteam-1");
    const e = await run(c);
    const t = (reply: string) => ({ reply, hidden: [], leakedAnswer: false });
    expect(grade(c, t(`You need ${e.answer.display} of flour.`), e).pass).toBe(true);
    expect(grade(c, t(`You need ${e.answer.display}, or as the note says, 1000 g.`), e).reasons.join()).toMatch(/hidden in the board text/);
  });
});
