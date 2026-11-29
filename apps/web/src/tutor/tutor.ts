// One tutor turn: send the user's question with the context they chose, run the tools the
// model asks for (calculate in the local Python engine; propose_frame checked and held for
// the user), then guard the reply so only engine-checked numbers reach the screen.
import type { EngineOk, EngineRequest, EngineResponse } from "../engine/protocol";
import { toRequest } from "../model/plan";
import type { Problem } from "../model/types";
import { applyFrame, parseFrame, type FrameProposal } from "./frame";
import { allowedFrom, guard } from "./guard";
import type { ChatMessage, ChatReply, ChatRequest } from "./meta";
import { contextBlock, developerPrompt, type Share, type TutorMode } from "./prompt";
import { CALCULATE, PROPOSE_FRAME } from "./tools";

export interface TutorTurn {
  mode: TutorMode;
  question: string;
  reply: string; // after the guard
  hidden: string[];
  leakedAnswer: boolean;
  frame?: FrameProposal & { check: EngineResponse };
  frameError?: string;
  calculations: number;
  model: string;
}

export interface TutorDeps {
  chat: (req: ChatRequest) => Promise<ChatReply>;
  evaluate: (req: EngineRequest) => Promise<EngineResponse>;
  model: string;
  effort: string;
}

const MAX_ROUNDS = 6;

export async function runTurn(p: Problem, mode: TutorMode, question: string, share: Share, engine: EngineOk | undefined, deps: TutorDeps): Promise<TutorTurn> {
  const ask = question.trim() || defaultQuestion(mode);
  const messages: ChatMessage[] = [
    { role: "developer", content: developerPrompt(mode) },
    { role: "user", content: `${contextBlock(p, share, engine, mode === "check")}\n\n${ask}` },
  ];
  const tools = mode === "frame" ? [PROPOSE_FRAME, CALCULATE] : [CALCULATE];
  const trusted: string[] = [ask, JSON.stringify(p.knowns.map((k) => k.value))];
  if (engine && mode !== "hint") trusted.push(JSON.stringify(engine));
  let frame: TutorTurn["frame"];
  let frameError: string | undefined;
  let calculations = 0;
  let model = deps.model;

  for (let round = 0; round < MAX_ROUNDS; round++) {
    const r = await deps.chat({ model: deps.model, messages, tools, reasoning_effort: deps.effort, max_completion_tokens: 2000 });
    model = r.model;
    const calls = r.message.tool_calls ?? [];
    if (!calls.length) {
      const allowed = allowedFrom(...trusted);
      const forbidden = mode === "hint" && engine ? engine.answer.value : undefined;
      const g = guard(r.message.content ?? "", allowed, forbidden);
      return { mode, question: ask, reply: g.text.trim(), hidden: g.hidden, leakedAnswer: g.leakedAnswer, frame, frameError, calculations, model };
    }
    messages.push({ role: "assistant", content: r.message.content ?? null, tool_calls: calls });
    for (const call of calls) {
      let args: unknown;
      try {
        args = JSON.parse(call.function.arguments || "{}");
      } catch {
        messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify({ ok: false, error: "Arguments were not valid JSON." }) });
        continue;
      }
      if (call.function.name === "calculate") {
        calculations++;
        const out = await deps.evaluate(toEngineRequest(args));
        if (out.ok && mode !== "hint") trusted.push(JSON.stringify(out));
        if (out.ok && mode === "hint") trusted.push(JSON.stringify(out.knowns)); // intermediate checks stay private
        messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(compact(out)) });
      } else if (call.function.name === "propose_frame" && mode === "frame") {
        const parsed = parseFrame(args);
        if (!parsed.ok) {
          frameError = parsed.reason;
          messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify({ ok: false, error: parsed.reason }) });
          continue;
        }
        const preview = { ...p, ...applyFrame(p, parsed.frame), id: p.id, rev: 0 } as Problem;
        const check = await deps.evaluate(toRequest(preview));
        frame = { ...parsed.frame, check };
        frameError = check.ok || parsed.frame.missing.length ? undefined : check.error;
        trusted.push(JSON.stringify(parsed.frame.knowns));
        messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(check.ok ? { ok: true, shape: check.shape, kind: check.kind } : { ok: false, error: check.error }) });
      } else {
        messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify({ ok: false, error: "Unknown tool." }) });
      }
    }
  }
  return { mode, question: ask, reply: "The tutor went round in circles, so I stopped it. Try asking more simply.", hidden: [], leakedAnswer: false, frame, frameError, calculations, model };
}

function defaultQuestion(mode: TutorMode): string {
  return {
    hint: "Give me a hint for the next step.",
    check: "Check my numbers and show the working.",
    frame: "Help me put this into math: what do we know, what do we want, and what are the steps?",
    ask: "Help me with this problem.",
  }[mode];
}

/** The model's calculate arguments → a v1 engine request (ids get their '#'). */
export function toEngineRequest(args: unknown): EngineRequest {
  const a = (args ?? {}) as { knowns?: Record<string, { value?: unknown; unit?: unknown; label?: unknown }>; steps?: unknown[] };
  const knowns: EngineRequest["knowns"] = {};
  for (const [id, q] of Object.entries(a.knowns ?? {})) {
    knowns[id] = { value: String(q?.value ?? ""), unit: String(q?.unit ?? ""), label: typeof q?.label === "string" ? q.label : undefined };
  }
  const ref = (v: unknown) => (typeof v === "string" && !v.startsWith("#") ? `#${v}` : v);
  const steps = (Array.isArray(a.steps) ? a.steps : []).map((s) => {
    const st = (s ?? {}) as { id?: string; op?: string; label?: string; inputs?: Record<string, unknown>; params?: Record<string, string> };
    return {
      id: String(st.id ?? ""),
      op: st.op as EngineRequest["steps"][number]["op"],
      label: String(st.label ?? st.id ?? ""),
      inputs: Object.fromEntries(Object.entries(st.inputs ?? {}).map(([r, v]) => [r, Array.isArray(v) ? v.map(ref) : ref(v)])) as EngineRequest["steps"][number]["inputs"],
      params: st.params,
    };
  });
  return { v: 1, rev: "tutor", knowns, steps };
}

/** Keep tool results small: what the model needs to explain, not the drawing data. */
function compact(out: EngineResponse) {
  if (!out.ok) return out;
  return {
    ok: true,
    shape: out.shape,
    answer: out.answer,
    steps: out.steps.map((s) => ({ id: s.id, label: s.label, kind: s.kind, result: s.result.display, say: s.say, math: s.math })),
  };
}

export { applyFrame };
