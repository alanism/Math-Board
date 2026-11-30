import type { EngineOk, OpName } from "../engine/protocol";
import type { Sketch } from "./sketch";

/** Something the user knows: a number with a unit and a name. */
export interface Known {
  id: string;
  label: string;
  value: string;
  unit: string;
  hint?: string; // what this number means in the problem, e.g. "where it started"
  assumed?: boolean; // a best guess the companion made, not a number the user gave: change it if you know better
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
  result?: { rev: number; data: EngineOk };
  error?: { rev: number; message: string; step?: string };
  yourAnswer?: string;
  revealed?: boolean; // user asked to check: show results on the picture and the working
  sketch?: Sketch; // the user's own drawing
  notes?: TutorNote[]; // tutor replies the user chose to keep
  attachments?: Attachment[]; // photos and files: a worksheet, a quote, a receipt, a graded quiz
  hintsShown: number;
  createdAt: number;
  updatedAt: number;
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
  | { state: "pending" }
  | { state: "error"; message: string; step?: string };

export const BOARD_VERSION = 1;

export interface BoardExport {
  app: "math-board";
  version: typeof BOARD_VERSION;
  exportedAt: string;
  problems: Problem[];
}
