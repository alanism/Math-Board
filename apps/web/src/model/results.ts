// Results from a UCC math assessment: read the file the assessment exports, keep the missed
// questions, and turn one into a problem on the board. It only reads. Nothing done here goes
// back to the assessment, so practice can never change a score.
import { sameAnswer } from "./plan";
import type { FromTest, Problem, TestPicture } from "./types";

/** One sitting, as kept on this device. The learner's name and id are never read out of the file. */
export interface Sitting {
  id: string;
  test: string;
  takenAt?: string;
  total: number;
  correct: number;
  missed: FromTest[];
}

export class ResultsError extends Error {}

type Raw = Record<string, unknown>;
const isRaw = (v: unknown): v is Raw => !!v && typeof v === "object" && !Array.isArray(v);
const words = (v: unknown, max: number): string => (typeof v === "string" || (typeof v === "number" && Number.isFinite(v)) ? String(v).trim().slice(0, max) : "");
const whole = (v: unknown): number | undefined => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 10_000 ? v : undefined);

const MAX_FILE = 10_000_000; // characters: a long sitting is under one million
const MAX_ITEMS = 1000;
const MAX_PICTURE = 20_000;
export const MAX_SITTINGS = 30;

/** The export as data. The assessment saves JSON, or a text file with the same JSON in a fenced block. */
function dataIn(text: string): Raw | null {
  const fenced = /```json\s*([\s\S]*?)```/.exec(text);
  for (const t of [text, fenced?.[1]]) {
    if (!t) continue;
    try {
      const d: unknown = JSON.parse(t);
      if (isRaw(d)) return d;
    } catch {
      // not this one
    }
  }
  return null;
}

/** Does this look like an assessment export, rather than a Math Board one? */
export function isResults(text: string): boolean {
  const d = text.length <= MAX_FILE ? dataIn(text) : null;
  return !!d && isRaw(d.assessment) && Array.isArray(d.events);
}

export function readResults(text: string): Sitting {
  if (text.length > MAX_FILE) throw new ResultsError("That file is too big to be assessment results.");
  const d = dataIn(text);
  if (!d || !isRaw(d.assessment) || !Array.isArray(d.events)) {
    throw new ResultsError("That isn't a results file from a UCC assessment. On the results page, export the JSON file and choose that.");
  }
  const about = d.assessment;
  if (words(about.domain, 40) && words(about.domain, 40) !== "math") {
    throw new ResultsError("Those are results from a reading test. Math Board works with the math tests.");
  }
  const session = isRaw(d.session) ? d.session : {};
  const test = words(about.subdomain, 80) || words(about.name, 80).replace(/^UCC Assessment Lab:\s*/i, "") || "Math test";
  const started = words(session.ended_at, 40) || words(session.started_at, 40);
  const takenAt = Number.isNaN(Date.parse(started)) ? undefined : started;
  const events = d.events.slice(0, MAX_ITEMS).filter(isRaw);
  const id = words(session.session_id, 80) || `${test}:${takenAt ?? ""}:${events.length}`;
  const missed: FromTest[] = [];
  let correct = 0;
  events.forEach((e, i) => {
    if ((e.was_correct ?? e.is_correct) === true) {
      correct++;
      return;
    }
    const q = questionFrom(e, `${id}:${whole(e.item_index) ?? i + 1}`, test);
    if (q) missed.push(q);
  });
  return { id, test, takenAt, total: events.length, correct, missed };
}

function questionFrom(e: Raw, id: string, test: string): FromTest | null {
  const stimulus = isRaw(e.stimulus) ? e.stimulus : {};
  const question = words(e.question, 2000) || words(stimulus.prompt_text, 2000);
  if (!question) return null;
  const ledger = isRaw(e.ledger_decision) ? e.ledger_decision : {};
  const answer = words(e.selected_answer, 200) || words(e.student_answer, 200);
  const choices = Array.isArray(e.choices) ? e.choices.map((c) => words(c, 200)).filter(Boolean).slice(0, 12) : [];
  return {
    id,
    test,
    question,
    correct: words(e.correct_answer, 200),
    answered: answer || undefined,
    missed: e.timer_expired === true || e.response_pattern === "timeout" ? "time" : answer ? "wrong" : "blank",
    grade: whole(e.hidden_grade_level) ?? whole(e.grade_level),
    standard: words(ledger.standard_code, 24) || undefined,
    choices: choices.length ? choices : undefined,
    picture: pictureFrom(stimulus.lineage),
  };
}

function pictureFrom(v: unknown): TestPicture | undefined {
  if (!isRaw(v) || !isRaw(v.render_params)) return undefined;
  const kind = words(v.representation_id, 80);
  // Measured, so a file can't put something enormous on the board.
  return kind && JSON.stringify(v.render_params).length <= MAX_PICTURE ? { kind, params: v.render_params, alt: words(v.alt_text, 1000) } : undefined;
}

/** A question that arrives inside a Math Board file: the same checks as one from the assessment. */
export function sanitizeFromTest(v: unknown): FromTest | undefined {
  if (!isRaw(v)) return undefined;
  const picture = isRaw(v.picture) ? v.picture : {};
  const q = questionFrom(
    {
      question: v.question,
      correct_answer: v.correct,
      selected_answer: v.answered,
      timer_expired: v.missed === "time",
      grade_level: v.grade,
      choices: v.choices,
      ledger_decision: { standard_code: v.standard },
      stimulus: { lineage: { representation_id: picture.kind, render_params: picture.params, alt_text: picture.alt } },
    },
    words(v.id, 120),
    words(v.test, 80),
  );
  return q?.id ? q : undefined;
}

/** The question on the board: its words, and its choices when it had any. */
export function questionText(q: FromTest): string {
  return q.choices ? `${q.question}\n${q.choices.map((c, i) => `${i + 1}) ${c}`).join("\n")}` : q.question;
}

export function toProblem(q: FromTest, id: string, now = Date.now()): Problem {
  const short = q.question.split(/(?<=[.?!])\s/)[0].split(/\s+/);
  return {
    id,
    title: short.slice(0, 8).join(" ").replace(/[.?!,;:]+$/, "") + (short.length > 8 ? "…" : ""),
    kindId: "ucc-test",
    issue: questionText(q),
    knowns: [],
    want: "",
    steps: [],
    rev: 1,
    hintsShown: 0,
    createdAt: now,
    updatedAt: now,
    fromTest: q,
  };
}

export const missedBecause = (q: FromTest): string =>
  q.missed === "time" ? "ran out of time" : q.missed === "blank" ? "left blank" : `answered ${shortAnswer(q.answered ?? "")}`;

/** Is this the test's answer? The file writes thirds as 0.3333333333333333, and some questions ask
 *  for a rounded answer, so those two are compared to as many places as were written. */
export function matchesTest(answer: string, correct: string, question: string): boolean | null {
  const part = partAsked(answer, question);
  if (part !== null) return matchesTest(part, correct, "");
  const exact = sameAnswer(answer, correct);
  if (exact !== false) return exact;
  const [a, b] = [decimal(answer), decimal(correct)];
  if (!a || !b) return false;
  const near = (places: number) => Math.abs(a.value - b.value) <= 0.5 * 10 ** -places + 1e-9;
  if (b.places >= 10) return near(a.places >= 2 && a.places < 10 ? a.places : 9);
  return /\bround|\bnearest\b/i.test(question) && near(b.places);
}

/** When a question asks for one number out of an answer: the x of a point, the constant of 3x + 4,
 *  the greatest of a list in order. */
function partAsked(answer: string, question: string): string | null {
  const q = question.toLowerCase();
  answer = answer.trim().replace(/−/g, "-");
  const pair = /^\(([^,()]+), ([^,()]+)\)$/.exec(answer);
  const axis = /\b([xy])-coordinate/.exec(q)?.[1];
  if (pair && axis) return pair[axis === "x" ? 1 : 2];
  const line = /^(-?[\d./]*)[a-z](?: ([+-]) ([\d./]+))?$/.exec(answer);
  if (line && /coefficient of [a-z]\b/.test(q)) return line[1] === "" ? "1" : line[1] === "-" ? "-1" : line[1];
  if (line && /constant term/.test(q)) return line[3] ? `${line[2] === "+" ? "" : "-"}${line[3]}` : "0";
  const order = answer.split(/ [<=] /);
  if (order.length > 1) return /greatest|greater|most/.test(q) ? order[order.length - 1] : /least|less|smallest|farthest left/.test(q) ? order[0] : null;
  return null;
}

/** "… 1) x(x + 2)  2) 3(x − 1)": each choice ends where the next number comes and its own brackets
 *  are closed, so the "− 1) " inside one isn't taken for the start of another. */
function inWords(t: string): string[] {
  const out: string[] = [];
  let from = t.search(/(?:^|\s)1\) /);
  if (from < 0) return out;
  from = t.indexOf(")", from) + 2;
  for (let n = 2; ; n++) {
    let to = t.indexOf(` ${n}) `, from);
    const open = (piece: string) => piece.split("(").length > piece.split(")").length;
    while (to >= 0 && open(t.slice(from, to))) to = t.indexOf(` ${n}) `, to + 1);
    out.push(t.slice(from, to < 0 ? undefined : to));
    if (to < 0) return out;
    from = to + ` ${n}) `.length;
  }
}

/** What the question offers to choose from: its own list, or one written into its words or card. */
export function choicesOf(q: FromTest): string[] {
  if (q.choices) return q.choices;
  if (!/number of your choice/i.test(q.question)) return [];
  const written = inWords(q.question.replace(/\.?\s*Enter the number of your choice.*$/i, ""));
  if (written.length > 1) return written.map((c) => c.trim());
  const par = q.picture?.params ?? {};
  return [par.lines, par.items].flatMap((l) => (Array.isArray(l) ? l.slice(0, 12) : [])).filter((l): l is string => typeof l === "string").map((l) => l.replace(/^\d\) /, ""));
}

/** Where the test's answer is in the list. A results file can give a choice's words or its number. */
function rightChoice(q: FromTest): number {
  const choices = choicesOf(q);
  const asWords = q.choices ? choices.findIndex((c) => c === q.correct) : -1;
  if (asWords >= 0) return asWords;
  const n = Number(q.correct);
  return Number.isInteger(n) && n >= 1 && n <= choices.length ? n - 1 : -1;
}

/** Does an answer the engine worked out agree with the test's? For a list of choices the test
 *  only gives a place in the list, so the answer has to be one of the things on it. */
export function agrees(answer: string, q: FromTest): boolean {
  const choices = choicesOf(q);
  if (!choices.length) return matchesTest(answer, q.correct, q.question) === true;
  const one = partAsked(answer, q.question) ?? answer;
  const at = choices.findIndex((c) => sameAnswer(one, c.replace(/^[a-z]\([a-z]\) = /, "")) === true || c.endsWith(` the events are ${one}`));
  return at >= 0 && at === rightChoice(q);
}

/** Is what the user typed the test's answer? A choice counts by its number or its words. */
export function answersTest(typed: string, q: FromTest): boolean | null {
  const same = matchesTest(typed, q.correct, q.question);
  return same !== true && choicesOf(q).length > 0 && agrees(typed, q) ? true : same;
}

/** The test's answer as shown: a choice with its words, not only its number. */
export function correctAnswer(q: FromTest): string {
  const at = rightChoice(q);
  return at >= 0 ? `${at + 1}) ${choicesOf(q)[at]}` : shortAnswer(q.correct);
}

/** How far practice on a missed question has got. It stays on the board: the test isn't told. */
export function practised(p: Problem): "solved" | "looked" | null {
  if (!p.fromTest) return null;
  if (p.yourAnswer && answersTest(p.yourAnswer, p.fromTest) === true) return "solved";
  return p.revealed ? "looked" : null;
}

/** Where a fresh question comes from: the assessment itself, on its math tests. */
export const ASSESSMENT_URL = "https://uncommoncore.web.app/assessmenttest?track=math";

/** Each math test's own page, by the name its results file gives it. */
const TEST_PAGES: Record<string, string> = {
  "algebra readiness": "algebra-readiness",
  "base-10 & place value": "base-10-place-value",
  "fractions & ratio": "fractions-ratios",
  "fractions & ratios": "fractions-ratios",
  "geometry & spatial reasoning": "geometry-spatial",
  "measurement & data": "measurement-data",
  "rational numbers & signed quantity": "rational-number-system",
  "statistics & probability": "statistics-probability",
};

/** The test this question came from, opening on a fresh one like it. It carries the standard and
 *  the grade and nothing else: not the answer, and nothing about the learner. */
export function freshQuestionUrl(q: FromTest): string {
  const page = Object.hasOwn(TEST_PAGES, q.test.toLowerCase()) ? TEST_PAGES[q.test.toLowerCase()] : undefined;
  if (!page) return ASSESSMENT_URL;
  const url = new URL(`/ucc-cognition-under-pressure-assessment-test/${page}/`, ASSESSMENT_URL);
  if (q.standard) url.searchParams.set("standard", q.standard);
  if (q.grade !== undefined) url.searchParams.set("grade", String(q.grade));
  return url.href;
}

function decimal(t: string): { value: number; places: number } | null {
  const m = /^\s*([−-]?)(\d[\d,]*(?:\.(\d+))?|\.(\d+))(?:\/(\d+))?/.exec(t);
  if (!m) return null;
  const n = (Number(m[2].replace(/,/g, "")) / (m[5] ? Number(m[5]) : 1)) * (m[1] ? -1 : 1);
  return Number.isFinite(n) ? { value: n, places: m[5] ? 15 : (m[3] ?? m[4] ?? "").length } : null;
}

/** An answer as the file has it, without fifteen repeating decimals. */
export const shortAnswer = (t: string): string => t.replace(/(\.\d{4})\d{6,}/, "$1…");

/** Newest first; the same sitting brought in again replaces the earlier copy. */
export function withSitting(list: Sitting[], s: Sitting): Sitting[] {
  return [s, ...list.filter((x) => x.id !== s.id)].slice(0, MAX_SITTINGS);
}
