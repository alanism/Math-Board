// One tutor turn: send the user's question with the context they chose, run the tools the
// model asks for (calculate in the local Python engine; propose_frame checked and held for
// the user), then guard the reply so only engine-checked numbers reach the screen.
import type { EngineOk, EngineRequest, EngineResponse } from "../engine/protocol";
import { toRequest } from "../model/plan";
import type { Problem } from "../model/types";
import { applyFrame, parseFrame, type FrameProposal } from "./frame";
import { allowedFrom, guard, ungrounded } from "./guard";
import type { ChatMessage, ChatReply, ChatRequest } from "./meta";
import { contextBlock, developerPrompt, type Share, type TutorMode } from "./prompt";
import { CALCULATE, DRAW_ON_BOARD, PROPOSE_FRAME, normalizeKnowns, normalizeSteps } from "./tools";
import { applyDrawActions } from "./boardview";
import { EMPTY_SKETCH, type Sketch } from "../model/sketch";

export interface TutorTurn {
  mode: TutorMode;
  question: string;
  reply: string; // after the guard
  hidden: string[];
  leakedAnswer: boolean;
  frame?: FrameProposal & { check: EngineResponse; unverified: string[] }; // unverified: ids of knowns not in the user's words
  frameError?: string;
  calculations: number;
  model: string;
  drawing?: Sketch; // the board after the tutor's drawing actions, applied as one change
  drawn: string[];
}

export interface TutorDeps {
  snapshot?: string; // PNG data URL of the board, sent when the drawing is shared
  mascot?: import("../assistant/mascots").Mascot;
  chat: (req: ChatRequest) => Promise<ChatReply>;
  evaluate: (req: EngineRequest) => Promise<EngineResponse>;
  model: string;
  effort: string;
}

const MAX_ROUNDS = 6;

export async function runTurn(p: Problem, mode: TutorMode, question: string, share: Share, engine: EngineOk | undefined, deps: TutorDeps): Promise<TutorTurn> {
  const ask = question.trim() || defaultQuestion(mode);
  if (mode === "draw") share = { ...share, drawing: true }; // drawing needs to see the board
  const messages: ChatMessage[] = [
    { role: "developer", content: developerPrompt(mode, deps.mascot) },
    {
      role: "user",
      content:
        share.drawing && deps.snapshot
          ? [{ type: "text", text: `${contextBlock(p, share, engine, mode === "check")}\n\n${ask}` }, { type: "image_url", image_url: { url: deps.snapshot } }]
          : `${contextBlock(p, share, engine, mode === "check")}\n\n${ask}`,
    },
  ];
  const canDraw = mode === "draw" || (mode === "ask" && share.drawing);
  const tools = mode === "frame" ? [PROPOSE_FRAME, CALCULATE] : canDraw ? [DRAW_ON_BOARD, CALCULATE] : [CALCULATE];
  let drawing: Sketch | undefined;
  const drawn: string[] = [];
  const trusted: string[] = [ask, JSON.stringify(p.knowns.map((k) => k.value))];
  if (share.issue) trusted.push(p.issue); // the user's own numbers, in their own words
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
      const teaching = mode === "hint" || mode === "frame" || mode === "draw"; // tiny made-up cases are allowed
      const g = guard(r.message.content ?? "", allowed, forbidden, teaching ? 12 : 3);
      // An empty answer (often the model's reasoning used up its budget) is said, not shown blank.
      const reply = g.text.trim() || "The tutor didn't finish an answer. Try again, or ask more simply.";
      return { mode, question: ask, reply, hidden: g.hidden, leakedAnswer: g.leakedAnswer, frame, frameError, calculations, model, drawing, drawn };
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
        const req = toEngineRequest(args);
        const out = await deps.evaluate(req);
        // Only a result built from the user's numbers is "checked". In a hint, results stay private.
        const loose = ungrounded(Object.values(req.knowns).map((k) => k.value), allowedFrom(...trusted));
        if (out.ok && mode !== "hint" && !loose.length) trusted.push(JSON.stringify(out));
        const note = loose.length ? { unverified_inputs: loose, note: "These inputs are not the user's numbers or earlier results, so this result is not checked and will be hidden. Ask the user for the real value instead." } : {};
        messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify({ ...compact(out), ...note }) });
      } else if (call.function.name === "propose_frame" && mode === "frame") {
        const parsed = parseFrame(args);
        if (!parsed.ok) {
          frameError = parsed.reason;
          messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify({ ok: false, error: parsed.reason }) });
          continue;
        }
        const preview = { ...p, ...applyFrame(p, parsed.frame), id: p.id, rev: 0 } as Problem;
        const check = await deps.evaluate(toRequest(preview));
        // A proposed known the user never said is shown as "check this", and isn't trusted.
        const said = allowedFrom(...trusted);
        const unverified = parsed.frame.knowns.filter((k) => k.value.trim() && ungrounded([k.value], said).length).map((k) => k.id);
        frame = { ...parsed.frame, check, unverified };
        frameError = check.ok || parsed.frame.missing.length ? undefined : check.error;
        trusted.push(JSON.stringify(parsed.frame.knowns.filter((k) => !unverified.includes(k.id)).map((k) => k.value)));
        messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(check.ok ? { ok: true, shape: check.shape, kind: check.kind } : { ok: false, error: check.error }) });
      } else if (call.function.name === "draw_on_board" && canDraw) {
        const before = drawing ?? p.sketch ?? EMPTY_SKETCH;
        const allowed = allowedFrom(...trusted);
        const res = applyDrawActions(before, (args as { actions?: unknown }).actions, p.knowns.map((k) => k.id), (t) => guard(t, allowed).text);
        drawing = res.sketch;
        drawn.push(...res.applied);
        messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify({ ok: res.errors.length === 0, applied: res.applied, errors: res.errors }) });
      } else {
        messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify({ ok: false, error: "Unknown tool." }) });
      }
    }
  }
  return { mode, question: ask, reply: "The tutor went round in circles, so I stopped it. Try asking more simply.", hidden: [], leakedAnswer: false, frame, frameError, calculations, model, drawing, drawn };
}

function defaultQuestion(mode: TutorMode): string {
  return {
    hint: "Give me a hint for the next step.",
    check: "Check my numbers and show the working.",
    frame: "Help me put this into math: what do we know, what do we want, and what are the steps?",
    draw: "Draw this problem on my board so I can see it.",
    ask: "Help me with this problem.",
  }[mode];
}

/** The model's calculate arguments (list or map form) → a v1 engine request. */
export function toEngineRequest(args: unknown): EngineRequest {
  const a = (args ?? {}) as { knowns?: unknown; steps?: unknown };
  const knowns: EngineRequest["knowns"] = {};
  for (const k of normalizeKnowns(a.knowns)) if (k.id) knowns[k.id] = { value: k.value, unit: k.unit, label: k.label };
  const steps = normalizeSteps(a.steps).map((st) => ({
    id: st.id,
    op: st.op,
    label: st.label,
    inputs: Object.fromEntries(Object.entries(st.inputs).map(([r, v]) => [r, Array.isArray(v) ? v.map((x) => `#${x}`) : `#${v}`])),
    params: st.params,
  }));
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
