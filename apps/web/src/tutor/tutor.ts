// One tutor turn: send the user's question with the context they chose, run the tools the
// model asks for (calculate in the local Python engine; propose_frame checked and held for
// the user), then guard the reply so only engine-checked numbers reach the screen.
import type { EngineOk, EngineRequest, EngineResponse } from "../engine/protocol";
import { toRequest } from "../model/plan";
import type { Problem } from "../model/types";
import { applyFrame, parseFrame, type FrameProposal } from "./frame";
import { allowedFrom, answerNumbers, guard, requestNumbers, ungrounded } from "./guard";
import type { ChatMessage, ChatReply, ChatRequest } from "./chat";
import { contextBlock, developerPrompt, testNumbers, type Share, type TutorMode } from "./prompt";
import { CALCULATE, DRAW_ON_BOARD, PROPOSE_FRAME, normalizeKnowns, normalizeSteps } from "./tools";
import { applyDrawActions } from "./boardview";
import { EMPTY_SKETCH, type Sketch } from "../model/sketch";
import { applyBoardEdits, EDIT_BOARD, type BoardEdit } from "./boardedit";
import type { ContentPart } from "./chat";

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
  edit?: BoardEdit; // the companion's changes to the cards, applied as one undoable change
}

export interface TutorDeps {
  snapshot?: string; // PNG data URL of the board, sent when the drawing is shared
  mascot?: import("../assistant/mascots").Mascot;
  chat: (req: ChatRequest) => Promise<ChatReply>;
  evaluate: (req: EngineRequest) => Promise<EngineResponse>;
  model: string;
  effort: string;
}

const MAX_ROUNDS = 8;
const PHOTOS_IN = new Set<TutorMode>(["start", "homework"]); // modes that look at the photos themselves

export async function runTurn(p: Problem, mode: TutorMode, question: string, share: Share, engine: EngineOk | undefined, deps: TutorDeps): Promise<TutorTurn> {
  const ask = question.trim() || defaultQuestion(mode);
  if (mode === "draw") share = { ...share, drawing: true }; // drawing needs to see the board
  const text = `${contextBlock(p, share, engine, mode === "check")}\n\n${ask}`;
  const images: ContentPart[] = [
    ...(PHOTOS_IN.has(mode) && share.files !== false
      ? (p.attachments ?? []).filter((a) => a.kind === "image").slice(0, 6).map((a) => ({ type: "image_url" as const, image_url: { url: a.data } }))
      : []),
    ...(share.drawing && deps.snapshot ? [{ type: "image_url" as const, image_url: { url: deps.snapshot } }] : []),
  ];
  const messages: ChatMessage[] = [
    { role: "developer", content: developerPrompt(mode, deps.mascot) },
    { role: "user", content: images.length ? [{ type: "text", text }, ...images] : text },
  ];
  const canDraw = mode === "draw" || (mode === "ask" && share.drawing);
  const canEdit = mode === "ask" || mode === "start" || mode === "homework";
  const tools =
    mode === "frame" ? [PROPOSE_FRAME, CALCULATE]
    : mode === "draw" ? [DRAW_ON_BOARD, CALCULATE]
    : canEdit ? [EDIT_BOARD, CALCULATE, ...(canDraw ? [DRAW_ON_BOARD] : [])]
    : [CALCULATE];
  let board = { title: p.title, want: p.want, knowns: p.knowns, steps: p.steps };
  const edits: BoardEdit = { change: board, summary: [], errors: [] };
  let drawing: Sketch | undefined;
  const drawn: string[] = [];
  const trusted: string[] = [ask, JSON.stringify(p.knowns.map((k) => k.value))];
  if (share.issue) trusted.push(p.issue, testNumbers(p.fromTest)); // the user's own numbers, in their own words
  if (share.files !== false)
    for (const a of p.attachments ?? []) trusted.push(a.kind === "text" ? a.data.slice(0, 4000) : a.reading ?? ""); // what their photos and files show
  if (p.fromTest && mode === "check") trusted.push(p.fromTest.correct);
  if (engine && mode !== "hint") trusted.push(JSON.stringify(engine));
  let frame: TutorTurn["frame"];
  let frameError: string | undefined;
  let calculations = 0;
  let model = deps.model;

  for (let round = 0; round < MAX_ROUNDS; round++) {
    // Near the limit, ask for the answer in words instead of more tool calls, so a long set-up
    // ends with an answer rather than nothing.
    if (round === MAX_ROUNDS - 2) messages.push({ role: "user", content: "That's enough tool calls. Answer now in plain words, from what's on the board and what the engine checked." });
    const r = await deps.chat({ model: deps.model, messages, tools, reasoning_effort: deps.effort, max_completion_tokens: mode === "homework" || mode === "start" ? 3500 : 2000 }); // setting a board up takes more thought
    model = r.model;
    const calls = r.message.tool_calls ?? [];
    if (!calls.length) {
      const allowed = allowedFrom(...trusted);
      const right = engine?.answer.value ?? p.fromTest?.correct;
      const forbidden = mode === "hint" && right ? answerNumbers(right, allowed) : undefined;
      const teaching = mode === "hint" || mode === "frame" || mode === "draw"; // tiny made-up cases are allowed
      const g = guard(r.message.content ?? "", allowed, forbidden, teaching ? 12 : 3);
      // An empty answer (often the model's reasoning used up its budget) is said, not shown blank.
      const reply = g.text.trim() || "The tutor didn't finish an answer. Try again, or ask more simply.";
      const edit = edits.summary.length ? { ...edits, change: board } : undefined;
      return { mode, question: ask, reply, hidden: g.hidden, leakedAnswer: g.leakedAnswer, frame, frameError, calculations, model, drawing, drawn, edit };
    }
    messages.push({ role: "assistant", content: r.message.content ?? null, tool_calls: calls, native: r.message.native });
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
        const loose = ungrounded(requestNumbers(req), allowedFrom(...trusted));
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
      } else if (call.function.name === "edit_board" && canEdit) {
        const res = applyBoardEdits(board, (args as { actions?: unknown }).actions, allowedFrom(...trusted));
        board = res.change;
        edits.summary.push(...res.summary);
        edits.errors.push(...res.errors);
        // What the companion put on the board is visible there, labelled "assumed" where it guessed,
        // so the answer built on it may be shown; nothing hidden is trusted.
        trusted.push(JSON.stringify(board.knowns.map((k) => k.value)), JSON.stringify(board.steps.map((st) => st.params ?? {})));
        // The engine checks the board straight away, so a board it can't calculate gets fixed now.
        const check = board.steps.length ? await deps.evaluate(toRequest({ ...p, ...board, id: p.id, rev: 0 })) : undefined;
        if (check?.ok) trusted.push(JSON.stringify(check));
        const engine_check = !check ? "no steps yet" : check.ok ? { ok: true, answer: check.answer.display } : { ok: false, error: check.error, fix: "change the steps or units so the engine can calculate the board" };
        messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify({ ok: res.errors.length === 0, applied: res.summary, errors: res.errors, engine_check, board: { want: board.want, knowns: board.knowns.map((k) => ({ id: k.id, value: k.value, unit: k.unit, assumed: !!k.assumed })), steps: board.steps.map((st) => st.id) } }) });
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
  return { mode, question: ask, reply: "The tutor went round in circles, so I stopped it. Try asking more simply.", hidden: [], leakedAnswer: false, frame, frameError, calculations, model, drawing, drawn, edit: edits.summary.length ? { ...edits, change: board } : undefined };
}

function defaultQuestion(mode: TutorMode): string {
  return {
    hint: "Give me a hint for the next step.",
    check: "Check my numbers and show the working.",
    frame: "Help me put this into math: what do we know, what do we want, and what are the steps?",
    draw: "Draw this problem on my board so I can see it.",
    ask: "Help me with this problem.",
    start: "Here's what's going on. Set it up on the board and work it out.",
    homework: "Help me help my kid with this homework: what went wrong, and how do I explain it?",
    real: "Make this exercise real: the same numbers in a situation from everyday life.",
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
    steps: out.steps.map((s) => ({ id: s.id, label: s.label, kind: s.kind, result: s.result.display, say: s.say, math: s.math, ...(s.check && { check: s.check }) })),
  };
}

export { applyFrame };
