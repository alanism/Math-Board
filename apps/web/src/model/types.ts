import type { EngineOk, EnginePartial, OpName, Worked } from "../engine/protocol";
import type { Sketch } from "./sketch";

/** Something the user knows: a number with a unit and a name. */
export interface Known {
  id: string;
  label: string;
  value: string;
  unit: string;
  hint?: string; // what this number means in the problem, e.g. "where it started"
  assumed?: boolean; // a best guess the companion made, not a number the user gave: change it if you know better
  original?: string; // the number the problem gives; a different value on the board is a what-if being tried
  source?: string; // the words in the problem that give it, e.g. "300 g of flour", so it can be found there
}

/** A photo, a PDF page or a text file the user added to a problem. */
export interface Attachment {
  id: string;
  kind: "image" | "text";
  name: string; // "worksheet.pdf, page 2", "IMG_2041.jpg"
  data: string; // image: a JPEG/PNG data URL, at most 1600 px a side; text: the text itself
  reading?: string; // what the companion read in it; the user can correct this
  addedAt: number;
}

export interface PlanStep {
  id: string;
  op: OpName;
  label: string;
  inputs: Record<string, string | string[]>; // known or step ids, without '#'
  params?: Record<string, string>;
}

/** One problem on the board: the four cards. */
export interface Problem {
  id: string;
  title: string;
  kindId: string; // which starter frame it came from
  issue: string; // Domain card: the problem in the user's own words
  knowns: Known[]; // Concept card
  want: string; // Concept card: what we are trying to find
  steps: PlanStep[];
  rev: number; // increases on every input change
  result?: { rev: number; data: Worked }; // whole, or as much as the filled-in numbers allow
  error?: { rev: number; message: string; step?: string };
  yourAnswer?: string;
  revealed?: boolean; // user asked to check: show results on the picture and the working
  followed?: number; // how many steps of the picture, from the first, show what they come to
  sketch?: Sketch; // the user's own drawing
  notes?: TutorNote[]; // tutor replies the user chose to keep
  attachments?: Attachment[]; // photos and files: a worksheet, a quote, a receipt, a graded quiz
  kept?: KeptComparison[]; // what-ifs the user kept, with their reason: the decision stays with the working
  fromTest?: FromTest; // a question missed on a UCC assessment
  hintsShown: number;
  createdAt: number;
  updatedAt: number;
}

/** The data a test question's picture was drawn from. */
export interface TestPicture {
  kind: string; // the assessment's name for the kind of picture, e.g. "bar_chart_v1"
  params: Record<string, unknown>;
  alt: string; // the picture in words
}

/** A question missed on a UCC assessment, as the results file gives it. */
export interface FromTest {
  id: string; // the sitting and the question's place in it
  test: string; // "Measurement & Data"
  question: string;
  correct: string; // the test's own answer: hidden until the user checks
  answered?: string;
  missed: "wrong" | "time" | "blank";
  grade?: number;
  standard?: string; // "4.MD.4"
  choices?: string[];
  picture?: TestPicture;
}

/** A what-if the user kept: the board as it was being tried, and why. Both answers (the
 *  original numbers and the tried ones) are worked out again from these inputs when shown,
 *  like every other number on the board. */
export interface KeptComparison {
  id: string;
  at: number;
  note: string; // the user's reason, optional
  knowns: Known[]; // as tried; each known's original is the other side
  steps: PlanStep[];
}

export interface TutorNote {
  id: string;
  text: string;
  mode: string;
  model: string;
  at: number;
}

export type ProblemState =
  | { state: "empty" } // no plan yet: just started by talking or typing
  | { state: "verified"; data: EngineOk }
  | { state: "partial"; data: EnginePartial } // some numbers are blank: what follows from the rest
  | { state: "pending" }
  | { state: "error"; message: string; step?: string };

export const BOARD_VERSION = 1;

export interface BoardExport {
  app: "math-board";
  version: typeof BOARD_VERSION;
  exportedAt: string;
  problems: Problem[];
}
