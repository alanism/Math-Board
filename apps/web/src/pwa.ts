// Install and update plumbing for the installable web app.
// - Chrome, Edge and ChromeOS fire `beforeinstallprompt`; we keep it so our own Install
//   button (with the note for parents) can show the browser's install prompt.
// - Safari and Firefox install from their own menus; we show how instead.
// - A new version waits until the user chooses to reload.
import { registerSW } from "virtual:pwa-register";

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

type Listener = () => void;
const listeners = new Set<Listener>();
const notify = () => listeners.forEach((l) => l());

let deferred: InstallPromptEvent | null = null;
let updateReady = false;
let update: ((reload?: boolean) => Promise<void>) | null = null;

export function startPwa() {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // we show it from our own button, after the note
    deferred = e as InstallPromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    notify();
  });
  update = registerSW({
    immediate: true,
    onNeedRefresh() {
      // In the native app a new version arrives with the package, so take it straight away,
      // but only while the app is starting: never reload in the middle of someone's work.
      if (isNativeApp() && performance.now() < 20_000) {
        void applyUpdate();
        return;
      }
      updateReady = true;
      notify();
    },
  });
}

export function onPwaChange(fn: Listener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** The native Math Board app (apps/omarchy) says so in its user agent. */
export const isNativeApp = () => /\bMathBoardApp\//.test(navigator.userAgent);

export const isInstalled = () =>
  isNativeApp() || window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

export const canPromptInstall = () => deferred !== null;

export async function promptInstall(): Promise<"accepted" | "dismissed" | "unavailable"> {
  if (!deferred) return "unavailable";
  const e = deferred;
  deferred = null;
  await e.prompt();
  const { outcome } = await e.userChoice;
  notify();
  return outcome;
}

export const hasUpdate = () => updateReady;
export const applyUpdate = () => update?.(true);

/** Where to find "install" when the browser has no prompt we can show. */
export function manualInstallHint(): string {
  const ua = navigator.userAgent;
  if (/iPhone|iPad/.test(ua)) return "In Safari, tap Share, then Add to Home Screen.";
  if (/Macintosh/.test(ua) && /Safari/.test(ua) && !/Chrome|Chromium|Edg/.test(ua)) return "In Safari, choose File → Add to Dock.";
  if (/Firefox/.test(ua)) return "Firefox can't install web apps. Open Math Board in Chrome or Edge to install it, or keep using it in this tab.";
  return "Use your browser's menu and choose Install Math Board (or Add to Home Screen).";
}
