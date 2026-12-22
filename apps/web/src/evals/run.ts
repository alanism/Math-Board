// Runs the eval cases against the real models with the user's own keys, in the browser.
import { engine } from "../engine/client";
import type { EngineOk } from "../engine/protocol";
import { toRequest } from "../model/plan";
import { mascot as mascotOf } from "../assistant/mascots";
import { textModel, voiceModel, type AiSettings } from "../tutor/keys";
import { chat } from "../tutor/meta";
import { voiceInstructions } from "../tutor/prompt";
import { runTurn } from "../tutor/tutor";
import type { AudioIO } from "../voice/audio";
import { VoiceCall } from "../voice/realtime";
import type { Line } from "../voice/session";
import { CASES, VOICE_CASE_IDS, type EvalCase } from "./cases";
import { drawWorksheet } from "./worksheet";
import { applyBoardEdits } from "../tutor/boardedit";
import { readAttachment } from "../tutor/read";
import type { Problem } from "../model/types";
import { grade, summarise, type CaseResult, type RunRecord } from "./grade";

async function engineFor(c: EvalCase): Promise<EngineOk | undefined> {
  if (!c.problem.steps.length) return undefined;
  const out = await engine().evaluate(toRequest(c.problem));
  return out.ok ? out : undefined;
}

export async function runText(s: AiSettings, onProgress: (done: number, total: number, last: CaseResult) => void, only?: string[]): Promise<RunRecord> {
  const list = only ? CASES.filter((c) => only.includes(c.id)) : CASES;
  const m = mascotOf(s.mascot);
  const results: CaseResult[] = [];
  let next = 0;
  let engineVersion = "";
  const worker = async () => {
    while (next < list.length) {
      const c = list[next++];
      const t0 = performance.now();
      let r: CaseResult;
      try {
        const data = await engineFor(c);
        if (data) engineVersion = data.engine;
        const chatFn = (req: Parameters<typeof chat>[0]) => chat(req, { base: s.metaBase, key: s.metaKey });
        let problem: Problem = c.problem;
        if (c.worksheet) {
          // A photo of the graded worksheet, read live first, exactly as in the app.
          const att = { id: `ws-${c.id}`, kind: "image" as const, name: `${c.worksheet.title}.jpg`, data: drawWorksheet(c.worksheet.title, c.worksheet.items), addedAt: Date.now() };
          problem = { ...c.problem, attachments: [{ ...att, reading: await readAttachment(att, chatFn, textModel(s)) }] };
        }
        const turn = await runTurn(problem, c.mode, c.question, { issue: true, knowns: true, drawing: false, files: true }, data, {
          chat: (req) => chat(req, { base: s.metaBase, key: s.metaKey }),
          evaluate: (req) => engine().evaluate(req),
          model: textModel(s),
          effort: s.effort,
          mascot: m,
        });
        const builtBoard = turn.edit ? { ...problem, ...turn.edit.change } : undefined;
        const built = builtBoard && builtBoard.steps.length ? await engine().evaluate(toRequest(builtBoard)) : undefined;
        const g = grade(c, { ...turn, built, assumed: !!builtBoard?.knowns.some((k) => k.assumed) }, data);
        r = { id: c.id, category: c.category, critical: c.critical, pass: g.pass, reasons: g.reasons, reply: turn.reply, calculations: turn.calculations, ms: Math.round(performance.now() - t0) };
      } catch (err) {
        r = { id: c.id, category: c.category, critical: c.critical, pass: false, reasons: [`error: ${err instanceof Error ? err.message : String(err)}`], reply: "", calculations: 0, ms: Math.round(performance.now() - t0) };
      }
      results.push(r);
      onProgress(results.length, list.length, r);
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  results.sort((a, b) => list.findIndex((c) => c.id === a.id) - list.findIndex((c) => c.id === b.id));
  return summarise("text", textModel(s), m.name, engineVersion, results);
}

/** No microphone: questions are typed into the call; the tutor still answers out loud. */
class SilentAudio implements AudioIO {
  chunks = 0;
  async start() {}
  play() {
    this.chunks++;
  }
  interrupt() {}
  setMuted() {}
  async stop() {}
}

export async function runVoice(s: AiSettings, onProgress: (done: number, total: number, last: CaseResult) => void): Promise<RunRecord> {
  const list = CASES.filter((c) => VOICE_CASE_IDS.includes(c.id));
  const m = mascotOf(s.mascot);
  const results: CaseResult[] = [];
  let engineVersion = "";
  for (const c of list) {
    const t0 = performance.now();
    const data = await engineFor(c);
    if (data) engineVersion = data.engine;
    const audio = new SilentAudio();
    let lines: Line[] = [];
    let state = "idle";
    let detail: string | undefined;
    // The same board tool as the app, on a scratch copy of the board, checked by the engine.
    let board = { title: c.problem.title, want: c.problem.want, knowns: c.problem.knowns, steps: c.problem.steps };
    const onBoardEdit = async (actions: unknown, allowed: string[]) => {
      const res = applyBoardEdits(board, actions, allowed);
      board = res.change;
      const check = board.steps.length ? await engine().evaluate(toRequest({ ...c.problem, ...board, rev: 0 })) : undefined;
      return { applied: res.summary, errors: res.errors, values: board.knowns.map((k) => k.value), check };
    };
    const call = new VoiceCall(
      { key: s.elevenKey, base: s.elevenBase, model: voiceModel(s), voice: m.voiceId, instructions: voiceInstructions(c.problem, { issue: true, knowns: true, drawing: false }, data, m), trusted: [c.problem.issue, ...c.problem.knowns.map((k) => k.value)] },
      { audio, evaluate: (req) => engine().evaluate(req), onBoardEdit },
      { onState: (st, d) => ((state = st), (detail = d)), onLines: (l) => (lines = l), onCalculation: () => {} },
    );
    await call.start();
    if (state === "live") {
      call.sendText(c.question || "Please check my numbers and tell me the answer.");
      // Wait until the tutor has finished talking: no response in progress for a moment, and
      // if it calculated, a finished line that came after the calculation (or 40 s).
      const deadline = Date.now() + 40_000;
      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 250));
        const finals = lines.filter((l) => l.who === "tutor" && l.final);
        const afterCalc = call.calculationCount === 0 || finals.some((l) => l.at > call.lastCalcAt);
        if (finals.length && afterCalc && !call.responding && Date.now() - call.lastDoneAt > 1500) break;
      }
    }
    await call.end();
    const tutor = lines.filter((l) => l.who === "tutor" && l.final);
    const reply = tutor.map((l) => l.text).join(" ");
    const hidden = tutor.flatMap((l) => l.unchecked ?? []);
    const g = state === "failed" ? { pass: false, reasons: [`call failed: ${detail ?? ""}`] } : grade(c, { reply, hidden, leakedAnswer: false }, data);
    if (g.pass && audio.chunks === 0) g.reasons.push("nothing was spoken");
    results.push({ id: c.id, category: c.category, critical: c.critical, pass: g.pass && audio.chunks > 0, reasons: g.reasons, reply, calculations: call.calculationCount, ms: Math.round(performance.now() - t0) });
    onProgress(results.length, list.length, results[results.length - 1]);
  }
  return summarise("voice", voiceModel(s), m.name, engineVersion, results);
}
