// "Use on iPad": shown only when the Math Board launcher is serving this app on this computer.
// The iPad scans the code, follows the one-time setup page, and from then on runs Math Board by
// itself. Problems stay on the device that made them; Export and Import move them across.
import { useEffect, useRef, useState } from "react";

export interface LauncherInfo {
  computer: string;
  setupUrl: string;
  appUrl: string;
  profile: string;
}

/** The launcher answers launcher.json for this computer only; anywhere else this stays null. */
export function useLauncher(): LauncherInfo | null {
  const [info, setInfo] = useState<LauncherInfo | null>(null);
  useEffect(() => {
    let live = true;
    fetch(new URL("launcher.json", document.baseURI), { cache: "no-store" })
      .then(async (r) => {
        if (!r.ok || !(r.headers.get("content-type") ?? "").includes("json")) return;
        const j = (await r.json()) as Partial<LauncherInfo>;
        if (live && typeof j.setupUrl === "string" && typeof j.appUrl === "string" && typeof j.computer === "string") {
          setInfo({ computer: j.computer, setupUrl: j.setupUrl, appUrl: j.appUrl, profile: j.profile ?? `Math Board on ${j.computer}` });
        }
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  return info;
}

export function IpadDialog({ info, onClose }: { info: LauncherInfo; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);
  return (
    <dialog ref={ref} className="picker ipad" onClose={onClose} aria-label="Use Math Board on an iPad">
      <h2>Use on iPad</h2>
      <p className="picker-sub">On the same Wi-Fi as {info.computer}. Once, about two minutes.</p>
      <div className="ipad-split">
        <img className="ipad-qr" src={new URL("ipad-qr.svg", document.baseURI).href} width={220} height={220} alt={`QR code for ${info.setupUrl}`} />
        <ol className="ipad-steps">
          <li>
            Scan the code with the iPad's camera, or open <strong>{info.setupUrl}</strong> in Safari.
          </li>
          <li>Download the profile, then install it in <strong>Settings → Profile Downloaded</strong>.</li>
          <li>
            Turn on <strong>{info.profile}</strong> in <strong>Settings → General → About → Certificate Trust Settings</strong>.
          </li>
          <li>
            Open Math Board and tap <strong>Share → Add to Home Screen</strong>.
          </li>
        </ol>
      </div>
      <p className="ipad-note">
        After that, Math Board runs on the iPad by itself, even when {info.computer} is off. Each device keeps its own problems: use Export and Import to move them across.
      </p>
      <button type="button" className="btn" onClick={() => ref.current?.close()}>Done</button>
    </dialog>
  );
}
