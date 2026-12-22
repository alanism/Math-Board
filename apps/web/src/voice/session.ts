// A voice call as the board sees it, whatever carries it. The local edition uses Eleven
// Realtime with the user's own key (voice/realtime.ts); the cloud edition uses GPT-Live through
// our server (src/voice/live.ts). The voice panel only ever talks to this interface.
import type { EngineRequest, EngineResponse } from "../engine/protocol";
import type { Mascot } from "../assistant/mascots";
import type { AiSettings } from "../tutor/keys";
import type { BoardEditor } from "./tools";

export type CallState = "idle" | "connecting" | "live" | "ended" | "failed";

export interface Line {
  id: string;
  who: "you" | "tutor";
  text: string;
  final: boolean;
  unchecked?: string[]; // numbers the tutor said that the engine never calculated
  at: number; // when this line last changed
}

export interface VoiceEvents {
  onState: (s: CallState, detail?: string) => void;
  onLines: (lines: Line[]) => void;
  onCalculation: (count: number) => void;
}

/** What every call needs, whichever edition makes it. */
export interface CallSetup {
  settings: AiSettings;
  mascot: Mascot;
  instructions: string;
  trusted: string[]; // numbers already on the board
  evaluate: (req: EngineRequest) => Promise<EngineResponse>;
  onBoardEdit?: BoardEditor;
}

export interface VoiceSession {
  readonly state: CallState;
  start(): Promise<void>;
  end(): Promise<void>;
  setMuted(muted: boolean): void;
}
