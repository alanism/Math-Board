import { describe, expect, it } from "vitest";
import type { EngineOk, EnginePartial } from "../engine/protocol";
import { applyResponse, edit, revKey, sameNumber, shownResult, stateOf } from "./plan";
import { exportBoard, parseImport } from "./store";
import { FRAMES, fromFrame } from "./templates";

const ok = (rev: string, value: string): EngineOk => ({
  ok: true,
  engine: "test",
  rev,
  shape: "one step",
  kind: "scaling",
  knowns: [],
  steps: [],
  answer: { step: "answer", label: "x", value, unit: "g", display: `${value} g` },
});

const partial = (rev: string): EnginePartial => ({
  ok: false,
  partial: true,
  engine: "test",
  rev,
  error: "Still needed: Cooking for.",
  needs: [{ id: "cooking_for", label: "Cooking for", problem: null }],
  knowns: [],
  steps: [],
  waiting: [{ id: "answer", op: "scale", label: "Flour for the new size", needs: ["cooking_for"] }],
});

describe("only current results are verified", () => {
  it("an edit makes the old result pending at once", () => {
    let p = fromFrame(FRAMES[0]);
    p = applyResponse(p, ok(revKey(p), "450"));
    expect(stateOf(p).state).toBe("verified");
    p = edit(p, { knowns: p.knowns.map((k) => (k.id === "cooking_for" ? { ...k, value: "8" } : k)) });
    expect(stateOf(p).state).toBe("pending");
  });

  it("two answers arriving in reverse order never leave the older one verified", () => {
    let p = fromFrame(FRAMES[0]);
    const oldKey = revKey(p);
    p = edit(p, {});
    const newKey = revKey(p);
    p = applyResponse(p, ok(newKey, "600")); // newer answer lands first
    p = applyResponse(p, ok(oldKey, "450")); // older answer lands last: ignored
    const s = stateOf(p);
    expect(s.state === "verified" && s.data.answer.value).toBe("600");
  });

  it("while recalculating, the last picture stays on show but is never verified", () => {
    let p = fromFrame(FRAMES[0]);
    const k1 = revKey(p);
    p = edit(p, {});
    const k2 = revKey(p);
    p = edit(p, {}); // a drag: the engine is two edits behind
    expect(shownResult(p)).toBeUndefined(); // nothing computed yet
    p = applyResponse(p, ok(k1, "450"));
    expect(stateOf(p).state).toBe("pending");
    expect(shownResult(p)).toMatchObject({ stale: true, data: { answer: { value: "450" } } });
    p = applyResponse(p, ok(k2, "500"));
    expect(shownResult(p)).toMatchObject({ stale: true, data: { answer: { value: "500" } } });
    p = applyResponse(p, ok(k1, "450")); // an older one arriving late doesn't replace a newer one
    expect(shownResult(p)?.data).toMatchObject({ answer: { value: "500" } });
    p = applyResponse(p, ok(revKey(p), "550"));
    expect(shownResult(p)).toMatchObject({ stale: false, data: { answer: { value: "550" } } });
    expect(stateOf(p).state).toBe("verified");
  });

  it("an error for the current inputs shows no picture, not an old one", () => {
    let p = fromFrame(FRAMES[0]);
    p = applyResponse(p, ok(revKey(p), "450"));
    p = edit(p, {});
    p = applyResponse(p, { ok: false, rev: revKey(p), error: "You can't scale from 0" });
    expect(shownResult(p)).toBeUndefined();
  });

  it("a blank number gives a partial result: drawn, never verified", () => {
    let p = fromFrame(FRAMES[0]);
    p = applyResponse(p, partial(revKey(p)));
    expect(stateOf(p).state).toBe("partial");
    expect(shownResult(p)).toMatchObject({ stale: false, data: { partial: true } });
    expect(p.error).toBeUndefined();
    p = edit(p, {}); // filling it in: the partial picture stays up, faded, until the answer lands
    expect(shownResult(p)).toMatchObject({ stale: true, data: { partial: true } });
    p = applyResponse(p, ok(revKey(p), "450"));
    expect(stateOf(p).state).toBe("verified");
  });

  it("a result for another problem is never kept", () => {
    let p = fromFrame(FRAMES[0]);
    p = edit(p, {});
    p = applyResponse(p, ok(`someone-else:${p.rev - 1}`, "999"));
    expect(p.result).toBeUndefined();
  });

  it("a failed recalculation removes the old verified mark", () => {
    let p = fromFrame(FRAMES[0]);
    p = applyResponse(p, ok(revKey(p), "450"));
    p = edit(p, {});
    p = applyResponse(p, { ok: false, rev: revKey(p), error: "timed out" });
    expect(stateOf(p).state).toBe("error");
  });

  it("imported boards are recalculated, not trusted", () => {
    let p = fromFrame(FRAMES[0]);
    p = applyResponse(p, ok(revKey(p), "450"));
    const [back] = parseImport(JSON.stringify(exportBoard([p])));
    expect(stateOf(back).state).toBe("pending");
    expect(back.knowns).toEqual(p.knowns);
  });

  it("rejects files that are not boards", () => {
    expect(() => parseImport("{}")).toThrow();
    expect(() => parseImport("nope")).toThrow();
  });
});

describe("unfilled knowns", () => {
  it("an empty known that no step uses is left out of the calculation", async () => {
    const { toRequest } = await import("./plan");
    const p = fromFrame(FRAMES[0]);
    const withMissing = { ...p, knowns: [...p.knowns, { id: "price", label: "price", value: "", unit: "" }] };
    expect(Object.keys(toRequest(withMissing).knowns)).not.toContain("price");
    const used = { ...withMissing, knowns: withMissing.knowns.map((k) => (k.id === "flour" ? { ...k, value: "" } : k)) };
    expect(Object.keys(toRequest(used).knowns)).toContain("flour");
  });
});

describe("checking the user's own answer exactly", () => {
  it.each([
    ["450", "450", true],
    ["450 g", "450", true],
    ["0.25", "1/4", true],
    ["1 1/2", "1.5", true],
    ["$7.50", "7.5", true],
    ["25%", "25", true],
    ["20", "25", false],
    ["abc", "25", null],
  ])("%s vs %s", (user, engineValue, want) => {
    expect(sameNumber(user, engineValue)).toBe(want);
  });
});
