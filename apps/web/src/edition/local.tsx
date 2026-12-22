// The local edition: bring your own keys. The board and the math need none; typing uses the
// user's own key (or a model on this computer) and talking uses their ElevenLabs key, sent straight
// from this browser.
import { voiceModel } from "../tutor/keys";
import { tutorReady } from "../tutor/providers";
import { KeysDialog } from "../ui/KeysDialog";
import { BrowserAudio } from "../voice/audio";
import { VoiceCall } from "../voice/realtime";
import type { Edition, SetupButtonProps } from "./edition";

function KeysButton({ settings, onOpen }: SetupButtonProps) {
  return (
    <button className="btn quiet" onClick={onOpen} title="Your own keys for the tutor and voice">
      Keys{tutorReady(settings) ? "" : " ·"}
    </button>
  );
}

export const localEdition: Edition = {
  id: "local",
  canTalk: (s) => !!s.elevenKey,
  canType: tutorReady,
  createCall: ({ settings, mascot, instructions, trusted, evaluate, onBoardEdit }, ev) =>
    new VoiceCall(
      { key: settings.elevenKey, base: settings.elevenBase, model: voiceModel(settings), voice: mascot.voiceId, instructions, trusted },
      { audio: new BrowserAudio(), evaluate, onBoardEdit },
      ev,
    ),
  voiceLabel: voiceModel,
  talkSetup: "add your ElevenLabs key",
  typeSetup: "add a key for the tutor",
  SetupButton: KeysButton,
  SetupDialog: KeysDialog,
  installable: true,
  modes: true,
};
