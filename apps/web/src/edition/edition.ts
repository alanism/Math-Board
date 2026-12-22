// What this product can do and how, for the board (src).
//
// The board never asks "which product am I?". It asks the edition what it can do and how to do
// it, so board code stays the same as Math Board's and fixes can move between the two repos.
// Anything this product does differently goes through this interface.
import { createContext, useContext, type ComponentType } from "react";
import type { AiSettings } from "../tutor/keys";
import type { CallSetup, VoiceEvents, VoiceSession } from "../voice/session";

export interface SetupButtonProps {
  settings: AiSettings;
  onOpen: () => void;
}

export interface SetupDialogProps {
  settings: AiSettings;
  onSave: (s: AiSettings) => void;
  onClose: () => void;
}

export interface Edition {
  id: "local" | "cloud";
  /** A voice call can be attempted now (local: an ElevenLabs key; cloud: signed in). */
  canTalk(s: AiSettings): boolean;
  /** The typed tutor and photo reading are on (local: a key, or a model on this computer; cloud: not offered yet). */
  canType(s: AiSettings): boolean;
  /** Make (not start) a voice call with this edition's provider. */
  createCall(setup: CallSetup, ev: VoiceEvents): VoiceSession;
  /** The model name kept on a voice line the user saves as a note. */
  voiceLabel(s: AiSettings): string;
  /** Where talking isn't possible yet: the words of the link that opens setup. */
  talkSetup: string;
  /** Where typing isn't possible: a link to setup, or null to leave the typed tutor out entirely. */
  typeSetup: string | null;
  /** The top-bar button for this edition's setup (Keys, or the account and minutes). */
  SetupButton: ComponentType<SetupButtonProps>;
  /** The dialog that button and the setup links open. */
  SetupDialog: ComponentType<SetupDialogProps>;
  /** Offer "Install" and say "Ready offline" (the local edition is an installable PWA). */
  installable: boolean;
  /** Show Casual / Thinking, which pick the user's own models (local only). */
  modes: boolean;
}

export const EditionContext = createContext<Edition | null>(null);

export function useEdition(): Edition {
  const e = useContext(EditionContext);
  if (!e) throw new Error("No edition: render the board inside <App edition={…} />.");
  return e;
}
