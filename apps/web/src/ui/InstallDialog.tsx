// The one note at install. Parents decide; nothing inside the app repeats it.
import { useEffect, useRef, useState } from "react";
import { canPromptInstall, manualInstallHint, promptInstall } from "../pwa";

export const INSTALL_NOTE = [
  "Math Board runs on this device. The math engine works offline and your boards stay here.",
  "The tutor and voice use your own keys. Whatever you share with them is sent to the company the key belongs to, whose own terms apply; with a Meta key in Casual mode, Meta may use it to train its models. A model on your own computer sends nothing anywhere. Voice uses the microphone only while a call is on.",
  "If your children use it, you decide what they share.",
];

export function InstallDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [result, setResult] = useState<string | null>(null);
  const prompt = canPromptInstall();
  useEffect(() => ref.current?.showModal(), []);

  const install = async () => {
    const outcome = await promptInstall();
    if (outcome === "accepted") ref.current?.close();
    else if (outcome === "dismissed") setResult("Not installed. You can keep using Math Board in this tab.");
    else setResult(manualInstallHint());
  };

  return (
    <dialog ref={ref} className="picker install" onClose={onClose} aria-label="Install Math Board">
      <h2>Install Math Board</h2>
      <p className="picker-sub">It opens in its own window, works offline, and needs no administrator password.</p>
      <div className="install-note">
        <strong>Before you install</strong>
        {INSTALL_NOTE.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
      {result && <p className="install-result" role="status">{result}</p>}
      {!prompt && !result && <p className="install-result">{manualInstallHint()}</p>}
      <div className="le-actions">
        <button type="button" className="btn" onClick={() => ref.current?.close()}>Not now</button>
        {prompt && <button type="button" className="btn btn-primary" onClick={() => void install()}>Install</button>}
      </div>
    </dialog>
  );
}
