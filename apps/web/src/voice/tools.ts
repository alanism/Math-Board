// What a voice companion may do during a call, shared by every voice provider (Eleven Realtime
// in the local edition, GPT-Live in the cloud edition), so the number rules never differ:
// `calculate` runs in the local engine, `edit_board` changes the cards, and every spoken
// number is checked against what the user said or the engine calculated.
import type { EngineRequest, EngineResponse } from "../engine/protocol";
import { allowedFrom, guard, requestNumbers, ungrounded, wordsToDigits } from "../tutor/guard";
import { CALCULATE, OPERATIONS_GUIDE } from "../tutor/tools";
import { EDIT_BOARD } from "../tutor/boardedit";
import { toEngineRequest } from "../tutor/tutor";

/** The companion's board edits during a call: applied to the latest board, one undo each. */
export type BoardEditor = (actions: unknown, allowed: string[]) => Promise<{ applied: string[]; errors: string[]; values: string[]; check?: EngineResponse }>;

/** In a call, when to use the board tool lives in its description, not the instructions. */
export const VOICE_EDIT_BOARD = {
  ...EDIT_BOARD,
  function: {
    ...EDIT_BOARD.function,
    description: "Use when the user gives a new number, corrects one, or asks you to change the board; not for answering questions. " + EDIT_BOARD.function.description.replace("listed in your instructions", "listed for calculate") + " Only say you changed the board after this tool says it worked.",
  },
};

/** A call keeps its instructions short, so the operations are described on the tool. */
const VOICE_CALCULATE = { ...CALCULATE, function: { ...CALCULATE.function, description: CALCULATE.function.description.replace("The operations and their roles are listed in your instructions. ", `${OPERATIONS_GUIDE} `) } };

/** The voice tools as flat function definitions (`{type, name, description, parameters}`). */
export function voiceTools(withBoard: boolean) {
  return [VOICE_CALCULATE, ...(withBoard ? [VOICE_EDIT_BOARD] : [])].map((t) => ({
    type: "function" as const,
    name: t.function.name,
    description: t.function.description,
    parameters: t.function.parameters,
  }));
}

export interface ToolContext {
  /** Everything the user said or the engine calculated; grows as the call goes on. */
  trusted: string[];
  evaluate: (req: EngineRequest) => Promise<EngineResponse>;
  onBoardEdit?: BoardEditor;
  onCalculated: () => void;
}

/** Run one tool call from the voice model and return its output (to be JSON-encoded). */
export async function runVoiceTool(name: string, args: string, ctx: ToolContext): Promise<unknown> {
  if (name === "edit_board" && ctx.onBoardEdit) {
    try {
      const res = await ctx.onBoardEdit((JSON.parse(args) as { actions?: unknown }).actions, allowedFrom(...ctx.trusted.map(wordsToDigits)));
      ctx.trusted.push(JSON.stringify(res.values)); // on the board, labelled where guessed
      if (res.check?.ok) ctx.trusted.push(JSON.stringify(res.check));
      const engine_check = !res.check ? "no steps yet" : res.check.ok ? { ok: true, answer: res.check.answer.display } : { ok: false, error: res.check.error, fix: "change the steps or units so the engine can calculate the board" };
      return { ok: res.errors.length === 0, applied: res.applied, errors: res.errors, engine_check };
    } catch {
      return { ok: false, error: "The arguments were not valid JSON." };
    }
  }
  if (name !== "calculate") return { ok: false, error: "Unknown tool." };
  try {
    const req = toEngineRequest(JSON.parse(args));
    const res = await ctx.evaluate(req);
    // A result built on numbers nobody said proves nothing: don't let it make them "checked".
    const loose = ungrounded(requestNumbers(req), allowedFrom(...ctx.trusted.map(wordsToDigits)));
    if (!res.ok) return res;
    if (!loose.length) ctx.trusted.push(JSON.stringify(res));
    ctx.onCalculated();
    const note = loose.length ? { unverified_inputs: loose, note: "These inputs are not the user's numbers, so this result is not checked. Ask the user for the real value instead of saying it." } : {};
    return { ok: true, answer: res.answer, steps: res.steps.map((s) => ({ label: s.label, result: s.result.display, say: s.say })), ...note };
  } catch {
    return { ok: false, error: "The arguments were not valid JSON." };
  }
}

/** Numbers in a finished companion line that nobody said and the engine never calculated. */
export function uncheckedNumbers(spoken: string, trusted: string[]): string[] | undefined {
  const hidden = guard(wordsToDigits(spoken), allowedFrom(...trusted.map(wordsToDigits))).hidden;
  return hidden.length ? hidden : undefined;
}
