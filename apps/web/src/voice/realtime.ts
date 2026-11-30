// A voice call with Eleven Realtime (OpenAI Realtime wire protocol), from the browser.
// 1. Mint a short-lived client secret with the user's own ElevenLabs key.
// 2. Open the socket, authenticating with the secret as a WebSocket subprotocol (as the
//    OpenAI agents SDK does in browsers, which ElevenLabs' own example uses).
// 3. Stream microphone audio; play the voice; run `calculate` locally when the model asks;
//    guard every spoken number against what the user said or the engine calculated.
import type { EngineRequest, EngineResponse } from "../engine/protocol";
import { allowedFrom, guard, requestNumbers, ungrounded, wordsToDigits } from "../tutor/guard";
import { CALCULATE } from "../tutor/tools";
import { EDIT_BOARD } from "../tutor/boardedit";

/** In a call, when to use the board tool lives in its description, not the instructions. */
const VOICE_EDIT_BOARD = {
  ...EDIT_BOARD,
  function: {
    ...EDIT_BOARD.function,
    description: "Use when the user gives a new number, corrects one, or asks you to change the board; not for answering questions. " + EDIT_BOARD.function.description + " Only say you changed the board after this tool says it worked.",
  },
};
import { toEngineRequest } from "../tutor/tutor";
import type { AudioIO } from "./audio";
import { floatToPcm16, fromBase64, pcm16ToFloat, toBase64, SAMPLE_RATE } from "./pcm";

export type CallState = "idle" | "connecting" | "live" | "ended" | "failed";

export interface Line {
  id: string;
  who: "you" | "tutor";
  text: string;
  final: boolean;
  unchecked?: string[]; // numbers the tutor said that the engine never calculated
  at: number; // when this line last changed
}

/** ElevenLabs voices add expression tags like "[excited]" to transcripts; they aren't words. */
export const stripTags = (t: string) => t.replace(/\[[a-z][a-z ]{0,20}\]\s*/gi, "").trim();

/** The companion's board edits during a call: applied to the latest board, one undo each. */
export type BoardEditor = (actions: unknown, allowed: string[]) => Promise<{ applied: string[]; errors: string[]; values: string[]; check?: EngineResponse }>;

export interface VoiceDeps {
  onBoardEdit?: BoardEditor;
  fetchImpl?: typeof fetch;
  makeSocket?: (url: string, protocols: string[]) => WebSocket;
  audio: AudioIO;
  evaluate: (req: EngineRequest) => Promise<EngineResponse>;
}

export interface VoiceOptions {
  key: string;
  base: string; // https://api.elevenlabs.io
  model: string; // eleven_realtime_v1_mini
  voice: string; // brian
  instructions: string;
  trusted: string[]; // numbers already on the board
}

export interface VoiceEvents {
  onState: (s: CallState, detail?: string) => void;
  onLines: (lines: Line[]) => void;
  onCalculation: (count: number) => void;
}

export class VoiceCall {
  private ws: WebSocket | null = null;
  private lines: Line[] = [];
  private raw = new Map<string, string>(); // transcript text as it streams, before tags are removed
  private trusted: string[];
  private calculations = 0;
  private handledCalls = new Set<string>();
  responding = false; // between response.created and response.done
  lastCalcAt = 0;
  lastDoneAt = 0;
  state: CallState = "idle";

  constructor(private o: VoiceOptions, private deps: VoiceDeps, private ev: VoiceEvents) {
    this.trusted = [...o.trusted];
  }

  private set(s: CallState, detail?: string) {
    this.state = s;
    this.ev.onState(s, detail);
  }

  async start(): Promise<void> {
    this.set("connecting");
    let secret: string;
    try {
      secret = await this.mint();
    } catch (err) {
      this.set("failed", err instanceof Error ? err.message : String(err));
      return;
    }
    const url = `${this.o.base.replace(/^http/, "ws")}/v1/convai/realtime`;
    const make = this.deps.makeSocket ?? ((u, p) => new WebSocket(u, p));
    const ws = make(url, ["realtime", `openai-insecure-api-key.${secret}`]);
    this.ws = ws;
    ws.onmessage = (m) => void this.onEvent(String(m.data));
    ws.onclose = (e) => {
      if (this.state === "ended") return;
      const why = e.code === 4001 ? "ElevenLabs didn't accept the voice session." : e.reason || (e.code === 1000 ? "The call ended." : `The call dropped (${e.code}).`);
      void this.finish(e.code === 1000 ? "ended" : "failed", why);
    };
    await new Promise<void>((resolve) => {
      ws.onopen = () => resolve();
      ws.addEventListener("close", () => resolve(), { once: true });
    });
    if (this.state !== "connecting") return;
    try {
      await this.deps.audio.start((frame) => this.send({ type: "input_audio_buffer.append", audio: toBase64(floatToPcm16(frame)) }));
    } catch (err) {
      const denied = err instanceof DOMException && (err.name === "NotAllowedError" || err.name === "SecurityError");
      await this.finish("failed", denied ? "Microphone access was blocked. Allow it for this site to talk." : "Couldn't start the microphone.");
      return;
    }
    this.set("live");
  }

  /** Short-lived credential, minted with the user's key. The key itself never goes on the socket. */
  private async mint(): Promise<string> {
    const fetchImpl = this.deps.fetchImpl ?? fetch;
    const body = {
      session: {
        type: "realtime",
        model: this.o.model,
        instructions: this.o.instructions,
        output_modalities: ["audio"],
        audio: {
          input: { format: { type: "audio/pcm", rate: SAMPLE_RATE }, turn_detection: { type: "semantic_vad", eagerness: "medium" } },
          output: { format: { type: "audio/pcm" }, voice: this.o.voice },
        },
        tools: [CALCULATE, ...(this.deps.onBoardEdit ? [VOICE_EDIT_BOARD] : [])].map((t) => ({ type: "function", name: t.function.name, description: t.function.description, parameters: t.function.parameters })),
      },
      expires_after: { anchor: "created_at", seconds: 600 },
    };
    let r: Response;
    try {
      r = await fetchImpl(`${this.o.base}/v1/convai/realtime/client_secrets`, {
        method: "POST",
        headers: { "xi-api-key": this.o.key, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    } catch {
      throw new Error("Couldn't reach ElevenLabs. Check the internet connection.");
    }
    if (r.status === 401) throw new Error("ElevenLabs didn't accept the key. Check it under Keys.");
    if (!r.ok) {
      let msg = "";
      try {
        const j = (await r.json()) as { detail?: unknown; message?: string };
        msg = typeof j.detail === "string" ? j.detail : j.message ?? JSON.stringify(j.detail ?? "");
      } catch {
        /* no body */
      }
      throw new Error(msg ? `ElevenLabs: ${msg}` : `ElevenLabs answered with an error (${r.status}).`);
    }
    const j = (await r.json()) as { value?: string };
    if (!j.value) throw new Error("ElevenLabs didn't return a voice session.");
    return j.value;
  }

  private send(ev: object) {
    if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(ev));
  }

  private line(id: string, who: Line["who"], text: string, final: boolean) {
    const i = this.lines.findIndex((l) => l.id === id);
    // Spoken numbers arrive as words ("eight cans"); check them as numbers.
    const shown = who === "tutor" ? stripTags(text) : text;
    const unchecked = who === "tutor" && final ? guard(wordsToDigits(shown), allowedFrom(...this.trusted.map(wordsToDigits))).hidden : undefined;
    const next: Line = { id, who, text: shown, final, unchecked: unchecked?.length ? unchecked : undefined, at: Date.now() };
    this.lines = i < 0 ? [...this.lines, next] : this.lines.map((l, j) => (j === i ? next : l));
    this.ev.onLines(this.lines);
  }

  private async onEvent(raw: string) {
    let e: Record<string, unknown>;
    try {
      e = JSON.parse(raw);
    } catch {
      return;
    }
    switch (e.type) {
      case "response.output_audio.delta":
      case "response.audio.delta":
        if (typeof e.delta === "string") this.deps.audio.play(pcm16ToFloat(fromBase64(e.delta)));
        break;
      case "response.created":
        this.responding = true;
        break;
      case "response.done":
        this.responding = false;
        this.lastDoneAt = Date.now();
        break;
      case "input_audio_buffer.speech_started":
        this.deps.audio.interrupt(); // the user is talking: stop the voice at once
        break;
      case "conversation.item.input_audio_transcription.completed":
        if (typeof e.transcript === "string") {
          this.trusted.push(e.transcript); // numbers the user said are theirs to use
          this.line(String(e.item_id), "you", e.transcript, true);
        }
        break;
      case "response.output_audio_transcript.delta": {
        const id = String(e.item_id);
        const raw = (this.raw.get(id) ?? "") + String(e.delta ?? "");
        this.raw.set(id, raw);
        this.line(id, "tutor", raw, false);
        break;
      }
      case "response.output_audio_transcript.done":
        this.line(String(e.item_id), "tutor", String(e.transcript ?? ""), true);
        break;
      case "response.output_item.done": {
        const item = e.item as { type?: string; status?: string; call_id?: string; name?: string; arguments?: string } | undefined;
        if (item?.type === "function_call" && item.call_id) await this.toolCall(item.call_id, item.name ?? "", item.arguments ?? "{}");
        break;
      }
      case "response.function_call_arguments.done":
        if (typeof e.call_id === "string") await this.toolCall(e.call_id, String(e.name ?? ""), String(e.arguments ?? "{}"));
        break;
      case "error": {
        const err = e.error as { message?: string } | undefined;
        this.line(`err${Date.now()}`, "tutor", `(${err?.message ?? "The voice service reported an error."})`, true);
        break;
      }
    }
  }

  private async toolCall(callId: string, name: string, args: string) {
    if (this.handledCalls.has(callId)) return; // some servers send both events for one call
    this.handledCalls.add(callId);
    let output: unknown;
    if (name === "edit_board" && this.deps.onBoardEdit) {
      try {
        const res = await this.deps.onBoardEdit((JSON.parse(args) as { actions?: unknown }).actions, allowedFrom(...this.trusted.map(wordsToDigits)));
        this.trusted.push(JSON.stringify(res.values)); // on the board, labelled where guessed
        if (res.check?.ok) this.trusted.push(JSON.stringify(res.check));
        const engine_check = !res.check ? "no steps yet" : res.check.ok ? { ok: true, answer: res.check.answer.display } : { ok: false, error: res.check.error, fix: "change the steps or units so the engine can calculate the board" };
        output = { ok: res.errors.length === 0, applied: res.applied, errors: res.errors, engine_check };
      } catch {
        output = { ok: false, error: "The arguments were not valid JSON." };
      }
    } else if (name !== "calculate") output = { ok: false, error: "Unknown tool." };
    else {
      try {
        const req = toEngineRequest(JSON.parse(args));
        const res = await this.deps.evaluate(req);
        // A result built on numbers nobody said proves nothing: don't let it make them "checked".
        const loose = ungrounded(requestNumbers(req), allowedFrom(...this.trusted.map(wordsToDigits)));
        if (res.ok) {
          if (!loose.length) this.trusted.push(JSON.stringify(res));
          this.calculations++;
          this.lastCalcAt = Date.now();
          this.ev.onCalculation(this.calculations);
          const note = loose.length ? { unverified_inputs: loose, note: "These inputs are not the user's numbers, so this result is not checked. Ask the user for the real value instead of saying it." } : {};
          output = { ok: true, answer: res.answer, steps: res.steps.map((s) => ({ label: s.label, result: s.result.display, say: s.say })), ...note };
        } else output = res;
      } catch {
        output = { ok: false, error: "The arguments were not valid JSON." };
      }
    }
    this.send({ type: "conversation.item.create", item: { type: "function_call_output", call_id: callId, output: JSON.stringify(output) } });
    this.send({ type: "response.create" });
  }

  /** Send a typed question into the live call (used by the voice eval; the answer is spoken). */
  sendText(text: string) {
    this.trusted.push(text);
    this.send({ type: "conversation.item.create", item: { type: "message", role: "user", content: [{ type: "input_text", text }] } });
    this.send({ type: "response.create" });
  }

  get calculationCount() {
    return this.calculations;
  }

  setMuted(m: boolean) {
    this.deps.audio.setMuted(m);
  }

  /** End the call: the microphone is released first, then the socket. */
  async end(): Promise<void> {
    await this.finish("ended");
  }

  private async finish(s: CallState, detail?: string) {
    if (this.state === "ended" || this.state === "failed") return;
    this.state = s;
    await this.deps.audio.stop();
    try {
      this.ws?.close(1000);
    } catch {
      /* already closed */
    }
    this.ws = null;
    this.set(s, detail);
  }
}
