// The local edition: bring your own keys. The board and the math need none; typing uses the
// user's Meta key and talking uses their ElevenLabs key, both sent straight from this browser.
import { voiceModel } from "../tutor/keys";
import { KeysDialog } from "../ui/KeysDialog";
import { BrowserAudio } from "../voice/audio";
import { VoiceCall } from "../voice/realtime";
import type { Edition, SetupButtonProps } from "./edition";

function KeysButton({ settings, onOpen }: SetupButtonProps) {
  return (
    <button className="btn quiet" onClick={onOpen} title="Your Meta and ElevenLabs keys">
      Keys{settings.metaKey ? "" : " ·"}
    </button>
  );
}

export const localEdition: Edition = {
  id: "local",
  canTalk: (s) => !!s.elevenKey,
  canType: (s) => !!s.metaKey,
  createCall: ({ settings, mascot, instructions, trusted, evaluate, onBoardEdit }, ev) =>
    new VoiceCall(
      { key: settings.elevenKey, base: settings.elevenBase, model: voiceModel(settings), voice: mascot.voiceId, instructions, trusted },
      { audio: new BrowserAudio(), evaluate, onBoardEdit },
      ev,
    ),
  voiceLabel: voiceModel,
  talkSetup: "add your ElevenLabs key",
  typeSetup: "add your Meta key",
  SetupButton: KeysButton,
  SetupDialog: KeysDialog,
  installable: true,
  modes: true,
};
