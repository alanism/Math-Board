// The voice call, between the top bar's "Talk to Phaedra" button and the voice panel on the
// open problem: the button asks for a call to start or end; the panel runs it and says how it's
// going. One place, so the button always shows the real state of the call.
import type { CallState } from "../voice/session";

type Request = "start" | "end";
const requests = new Set<(r: Request) => void>();
const states = new Set<(s: CallState, detail?: string) => void>();
let current: CallState = "idle";
let currentDetail: string | undefined;

/** From the top bar: start a call about the open problem, or end the one that's on. */
export function requestCall(r: Request): boolean {
  requests.forEach((fn) => fn(r));
  return requests.size > 0; // false: no problem is open to talk about
}

/** The voice panel listens for requests while a problem is open. */
export function onCallRequest(fn: (r: Request) => void): () => void {
  requests.add(fn);
  return () => void requests.delete(fn);
}

/** The voice panel reports the call's state (and why it failed); the top bar shows it. */
export function setCallState(s: CallState, detail?: string) {
  if (s === current && detail === currentDetail) return;
  current = s;
  currentDetail = detail;
  states.forEach((fn) => fn(s, detail));
}

export function onCallState(fn: (s: CallState, detail?: string) => void): () => void {
  states.add(fn);
  fn(current, currentDetail);
  return () => void states.delete(fn);
}
