// The four UCC mascots (UCC-ai-mascots v1.0.0, bundled under public/mascots).
// Each has an ElevenLabs voice ID for voice calls and a manner the tutor takes on.
// Realtime mode takes a voice ID directly; no ElevenLabs agent ID is needed here.

export type MascotId = "phaedra" | "clio" | "soteria" | "calypso";
export type MascotState = "default" | "idle" | "working" | "listening";

export interface Mascot {
  id: MascotId;
  name: string;
  animal: string;
  voiceName: string;
  voiceId: string;
  manner: string; // how this tutor talks, given to the model
  blurb: string; // what the user sees in the picker
}

export const MASCOTS: Mascot[] = [
  {
    id: "phaedra",
    name: "Phaedra",
    animal: "Pomeranian",
    voiceName: "Jessica",
    voiceId: "r1KmysJdVYZjJCm4mL3b",
    manner: "Warm and encouraging. Celebrate small wins, keep things light, and get straight to a picture.",
    blurb: "Warm and encouraging. Gets you drawing fast.",
  },
  {
    id: "clio",
    name: "Clio",
    animal: "Sand Kitten",
    voiceName: "Lauren",
    voiceId: "DODLEQrClDo8wCz460ld",
    manner: "Curious and playful. Ask 'what if…' questions about the user's own numbers, and try a smaller case when giving a hint.",
    blurb: "Curious. Asks 'what if…' and tries a smaller case.",
  },
  {
    id: "soteria",
    name: "Soteria",
    animal: "Snooze Sloth",
    voiceName: "Hope",
    voiceId: "tnSpp4vdxKPjI9w0GnoV",
    manner: "Calm and patient. Go one small step at a time and check understanding before moving on.",
    blurb: "Calm and patient. One small step at a time.",
  },
  {
    id: "calypso",
    name: "Calypso",
    animal: "River Capybara",
    voiceName: "Siren",
    voiceId: "eXpIbVcVbLo8ZJQDlDnl",
    manner: "Easygoing and clever. Work backward from the goal and look for the shortcut.",
    blurb: "Easygoing. Works backward from the goal.",
  },
];

export const mascot = (id: string | undefined): Mascot => MASCOTS.find((m) => m.id === id) ?? MASCOTS[0];

export function avatarUrl(id: MascotId, state: MascotState, size: 128 | 256 = 128): string {
  return new URL(`mascots/${id}/${state}-${size}.png`, document.baseURI).href;
}

export const cheerUrl = (id: MascotId) => new URL(`mascots/${id}/cheer.png`, document.baseURI).href;
export const hopUrl = (id: MascotId) => new URL(`mascots/${id}/hop.webp`, document.baseURI).href;

/** What the assistant is doing right now, shown on the avatar. One place, many writers. */
type Listener = (s: MascotState) => void;
let current: MascotState = "default";
const listeners = new Set<Listener>();
const busy = new Map<string, MascotState>();

export function setActivity(source: string, state: MascotState | null) {
  if (state) busy.set(source, state);
  else busy.delete(source);
  const next = [...busy.values()].includes("listening") ? "listening" : busy.size ? "working" : "default";
  if (next !== current) {
    current = next;
    for (const l of listeners) l(current);
  }
}

export function onActivity(fn: Listener): () => void {
  listeners.add(fn);
  fn(current);
  return () => listeners.delete(fn);
}
