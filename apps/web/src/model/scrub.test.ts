import { describe, expect, it } from "vitest";
import { nudged, scrubbable, stepsFor } from "./scrub";

describe("scrubbing a number", () => {
  it("steps by an amount that suits the number", () => {
    expect(scrubbable("6")?.step).toBe(1);
    expect(scrubbable("62")?.step).toBe(1);
    expect(scrubbable("300")?.step).toBe(10);
    expect(scrubbable("1200")?.step).toBe(100);
    expect(scrubbable("2.4")?.step).toBeCloseTo(0.1);
    expect(scrubbable("3.89")?.step).toBeCloseTo(0.01);
    expect(scrubbable("12.5")?.step).toBe(1);
  });

  it("writes the new value the way the old one was written", () => {
    expect(nudged(scrubbable("6")!, 2)).toBe("8");
    expect(nudged(scrubbable("300")!, -3)).toBe("270");
    expect(nudged(scrubbable("2.4")!, 3)).toBe("2.7");
    expect(nudged(scrubbable("2.40")!, 1)).toBe("2.41"); // written to the hundredth, so it steps by one
    expect(nudged(scrubbable("3.89")!, 1)).toBe("3.90");
    expect(nudged(scrubbable("12.5")!, 1)).toBe("13.5");
  });

  it("never pushes a positive amount to 0 or below", () => {
    expect(nudged(scrubbable("4")!, -10)).toBe("1");
    expect(nudged(scrubbable("300")!, -100)).toBe("10");
    expect(nudged(scrubbable("12.5")!, -40)).toBe("0.5");
    expect(nudged(scrubbable("0.3")!, -9)).toBe("0.1");
  });

  it("lets zero and negative numbers move freely, without a -0", () => {
    expect(nudged(scrubbable("0")!, -2)).toBe("-2");
    expect(nudged(scrubbable("-1")!, 1)).toBe("0");
  });

  it("leaves fractions, mixed numbers and words for typing", () => {
    for (const t of ["3/4", "1 1/2", "$3.89", "1,200", "", "abc", "1e5", "."]) expect(scrubbable(t)).toBeNull();
  });

  it("turns a drag into whole steps", () => {
    expect(stepsFor(0, 8)).toBe(0);
    expect(stepsFor(3, 8)).toBe(0);
    expect(stepsFor(5, 8)).toBe(1);
    expect(stepsFor(-17, 8)).toBe(-2);
    expect(stepsFor(10, 0)).toBe(10); // a step under a pixel counts as one pixel
  });
});
