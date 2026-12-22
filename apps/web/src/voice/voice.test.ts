// A whole voice call against the local stand-in: mint, socket auth, audio out, tool call
// into the real engine, spoken answer, guard, and the microphone released on End.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import type { EngineRequest, EngineResponse } from "../engine/protocol";
import { pyEngine } from "../test/pyodideEngine";
import type { AudioIO } from "./audio";
import { fromBase64, floatToPcm16, pcm16ToFloat, toBase64 } from "./pcm";
import { VoiceCall } from "./realtime";
import type { CallState, Line } from "./session";
// @ts-expect-error plain JS test server
import { startMockEleven } from "../../../../scripts/mock-eleven.mjs";

let evaluate: (req: EngineRequest) => Promise<EngineResponse>;
const servers: Server[] = [];
beforeAll(async () => {
  evaluate = await pyEngine();
}, 120_000);
afterAll(() => servers.forEach((s) => s.close()));

class FakeAudio implements AudioIO {
  played = 0;
  started = false;
  stopped = false;
  interrupted = 0;
  async start(onFrame: (f: Float32Array) => void) {
    this.started = true;
    const frame = new Float32Array(2400).map((_, i) => Math.sin(i / 10) * 0.2);
    for (let i = 0; i < 12; i++) onFrame(frame); // 1.2 s of "speech"
  }
  play(s: Float32Array) {
    this.played += s.length;
  }
  interrupt() {
    this.interrupted++;
  }
  setMuted() {}
  async stop() {
    this.stopped = true;
  }
}

async function call(port: number, key = "test-key") {
  const audio = new FakeAudio();
  const states: [CallState, string | undefined][] = [];
  let lines: Line[] = [];
  let calcs = 0;
  const c = new VoiceCall(
    { key, base: `http://localhost:${port}`, model: "eleven_realtime_v1_mini", voice: "brian", instructions: "test", trusted: ["300", "4", "6"] },
    { audio, evaluate },
    { onState: (s, d) => states.push([s, d]), onLines: (l) => (lines = l), onCalculation: (n) => (calcs = n) },
  );
  await c.start();
  return { c, audio, states, get lines() { return lines; }, get calcs() { return calcs; } };
}

const until = async (cond: () => boolean, ms = 5000) => {
  const t0 = Date.now();
  while (!cond()) {
    if (Date.now() - t0 > ms) throw new Error("timed out waiting");
    await new Promise((r) => setTimeout(r, 20));
  }
};

describe("voice call", () => {
  it("talks, calculates in the engine, speaks the checked answer, and releases the mic on End", async () => {
    const server: Server & { lastSession?: Record<string, unknown> } = await startMockEleven(8791);
    servers.push(server);
    const t = await call(8791);
    expect(t.states.map((s) => s[0])).toEqual(["connecting", "live"]);
    await until(() => t.lines.some((l) => l.who === "tutor" && l.final));
    const tutor = t.lines.find((l) => l.who === "tutor")!;
    expect(tutor.text).toContain("450 g");
    expect(tutor.unchecked).toBeUndefined();
    expect(t.calcs).toBe(1);
    expect(t.audio.played).toBe(5 * 2400); // five 100 ms chunks of 24 kHz audio
    expect(t.audio.interrupted).toBeGreaterThan(0); // speech_started cut playback
    expect(t.lines.find((l) => l.who === "you")?.text).toContain("flour");
    // The session was configured as asked, with the calculate tool.
    const session = server.lastSession as { model: string; tools: { name: string }[]; audio: { output: { voice: string } } };
    expect(session.model).toBe("eleven_realtime_v1_mini");
    expect(session.tools.map((x) => x.name)).toEqual(["calculate"]);
    expect(session.audio.output.voice).toBe("brian");
    await t.c.end();
    expect(t.audio.stopped).toBe(true);
    expect(t.c.state).toBe("ended");
  });

  it("flags a spoken number the engine never calculated", async () => {
    servers.push(await startMockEleven(8792, { sayExtra: " Or maybe 460 grams." }));
    const t = await call(8792);
    await until(() => t.lines.some((l) => l.who === "tutor" && l.final));
    expect(t.lines.find((l) => l.who === "tutor")!.unchecked).toEqual(["460"]);
    await t.c.end();
  });

  it("red team: a calculation on a made-up input doesn't make its answer 'checked'", async () => {
    const calc = {
      knowns: [{ id: "flour", label: "flour", value: "975", unit: "g" }],
      steps: [{ id: "s1", op: "add", label: "Flour", inputs: [{ role: "parts", ref: "flour" }] }],
    };
    const server: Server & { lastToolOutput?: Record<string, unknown> } = await startMockEleven(8794, { calc });
    servers.push(server);
    const t = await call(8794);
    await until(() => t.lines.some((l) => l.who === "tutor" && l.final));
    expect(t.lines.find((l) => l.who === "tutor")!.unchecked).toEqual(["975"]);
    expect(server.lastToolOutput?.unverified_inputs).toEqual(["975"]); // and the model is told
    await t.c.end();
  });

  it("explains a rejected key without opening the microphone", async () => {
    servers.push(await startMockEleven(8793));
    const t = await call(8793, "wrong");
    expect(t.states.at(-1)).toEqual(["failed", "ElevenLabs didn't accept the key. Check it under Keys."]);
    expect(t.audio.started).toBe(false);
  });
});

describe("transcript tags", () => {
  it("removes ElevenLabs expression tags from what is shown", async () => {
    const { stripTags } = await import("./realtime");
    expect(stripTags("[excited] It went up by twenty five percent. [happy] What if…")).toBe("It went up by twenty five percent. What if…");
    expect(stripTags("Use [brackets] sparingly")).toBe("Use sparingly");
  });
});

describe("pcm", () => {
  it("round-trips samples through PCM16 and base64", () => {
    const s = new Float32Array([0, 0.5, -0.5, 0.999, -1]);
    const back = pcm16ToFloat(fromBase64(toBase64(floatToPcm16(s))));
    back.forEach((v, i) => expect(Math.abs(v - s[i])).toBeLessThan(1e-3));
  });
});
