// What the iPad sees on the home Wi-Fi before it trusts this computer: one page of steps and
// the profile that installs this computer's Math Board authority. Also the QR codes.

import qrcode from "qrcode-generator";
import { certDer, fingerprint } from "./certs.ts";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));

/** A stable UUID from the authority's fingerprint, so downloading the profile again gives the
 *  same profile (iPadOS replaces it instead of adding a second one). */
const uuidFrom = (hex: string) => `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`.toUpperCase();

/** An Apple configuration profile holding this computer's authority (a root certificate). */
export async function profile(caPem: string, computer: string): Promise<string> {
  const fp = await fingerprint(caPem);
  const name = esc(`Math Board on ${computer}`);
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>PayloadContent</key>
  <array>
    <dict>
      <key>PayloadCertificateFileName</key>
      <string>math-board-${esc(computer)}.cer</string>
      <key>PayloadContent</key>
      <data>${b64(certDer(caPem))}</data>
      <key>PayloadDescription</key>
      <string>Lets this iPad open Math Board from ${name} over a secure connection. It only covers home-network addresses, never real websites.</string>
      <key>PayloadDisplayName</key>
      <string>${name}</string>
      <key>PayloadIdentifier</key>
      <string>app.mathboard.local.ca.${fp.slice(0, 16)}</string>
      <key>PayloadType</key>
      <string>com.apple.security.root</string>
      <key>PayloadUUID</key>
      <string>${uuidFrom(fp)}</string>
      <key>PayloadVersion</key>
      <integer>1</integer>
    </dict>
  </array>
  <key>PayloadDescription</key>
  <string>Math Board runs on ${name} and on this iPad. Nothing is sent anywhere else.</string>
  <key>PayloadDisplayName</key>
  <string>${name}</string>
  <key>PayloadIdentifier</key>
  <string>app.mathboard.local.${fp.slice(0, 16)}</string>
  <key>PayloadRemovalDisallowed</key>
  <false/>
  <key>PayloadType</key>
  <string>Configuration</string>
  <key>PayloadUUID</key>
  <string>${uuidFrom(fp.slice(32))}</string>
  <key>PayloadVersion</key>
  <integer>1</integer>
</dict>
</plist>
`;
}

function qr(text: string) {
  const q = qrcode(0, "M");
  q.addData(text);
  q.make();
  return q;
}

/** A QR code as SVG, for the "Use on iPad" dialog. */
export function qrSvg(text: string, cell = 6): string {
  const q = qr(text);
  const n = q.getModuleCount(), quiet = 4, size = (n + quiet * 2) * cell;
  let d = "";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${(c + quiet) * cell} ${(r + quiet) * cell}h${cell}v${cell}h-${cell}z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="${esc(text)}"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#2a2420"/></svg>`;
}

/** A QR code for the terminal, two rows per line with half blocks. */
export function qrText(text: string): string {
  const q = qr(text);
  const n = q.getModuleCount(), quiet = 2;
  const dark = (r: number, c: number) => r >= 0 && c >= 0 && r < n && c < n && q.isDark(r, c);
  const lines: string[] = [];
  for (let r = -quiet; r < n + quiet; r += 2) {
    let line = "";
    for (let c = -quiet; c < n + quiet; c++) {
      const top = dark(r, c), bottom = dark(r + 1, c);
      line += top && bottom ? " " : top ? "▄" : bottom ? "▀" : "█"; // light modules print as blocks
    }
    lines.push(line);
  }
  return lines.join("\n");
}

/** The page an iPad gets at http://<computer>.local:<port>/ before it trusts the computer. */
export function setupPage(o: { computer: string; appUrl: string; profileUrl: string }): string {
  const computer = esc(o.computer), appUrl = esc(o.appUrl), profileUrl = esc(o.profileUrl);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Set up Math Board on this iPad</title>
<style>
  :root { color-scheme: light; }
  body { margin: 0; min-height: 100vh; background: #d6a669; font: 18px/1.55 -apple-system, "Segoe UI", sans-serif; color: #2a2420; display: grid; place-items: start center; }
  main { background: #f8f5ee; max-width: 620px; margin: 32px 16px; padding: 28px 32px; box-shadow: 0 1px 2px rgb(58 44 30 / .2), 0 10px 24px -6px rgb(58 44 30 / .3); }
  h1 { font-size: 1.6rem; margin: 0 0 4px; }
  .sub { margin: 0 0 20px; color: #4a423b; }
  ol { padding-left: 1.3em; margin: 0; }
  li { margin: 0 0 18px; }
  .btn { display: inline-block; margin-top: 8px; padding: 12px 18px; min-height: 44px; box-sizing: border-box; border: 1.6px solid #2a2420; border-radius: 4px 9px 5px 10px; background: #df6b3c; color: #fff; text-decoration: none; font-weight: 600; }
  .btn.plain { background: #f8f2de; color: #2a2420; }
  .path { font-weight: 600; }
  .note { font-size: .9rem; color: #4a423b; border-top: 1.5px solid #c9d7ef; padding-top: 14px; margin-top: 8px; }
</style>
</head>
<body>
<main>
  <h1>Math Board on this iPad</h1>
  <p class="sub">Math Board runs on <strong>${computer}</strong>. Four steps, once. After that it runs on the iPad by itself, even when ${computer} is off.</p>
  <ol>
    <li>Download the profile that lets this iPad trust ${computer}.<br>
      <a class="btn" href="${profileUrl}">Download the profile</a><br>
      Safari asks to allow the download: choose <span class="path">Allow</span>.</li>
    <li>Open <span class="path">Settings</span>. Near the top, tap <span class="path">Profile Downloaded</span>, then <span class="path">Install</span>, and enter your passcode.</li>
    <li>In <span class="path">Settings → General → About → Certificate Trust Settings</span>, turn on <span class="path">Math Board on ${computer}</span>.</li>
    <li>Open Math Board, then tap <span class="path">Share → Add to Home Screen</span>.<br>
      <a class="btn plain" href="${appUrl}">Open Math Board</a></li>
  </ol>
  <p class="note">The profile only covers addresses on your home network (names ending in .local and home Wi-Fi addresses), never real websites. Remove it any time in Settings → General → VPN &amp; Device Management. To update Math Board later, open it while ${computer} is running Math Board.</p>
</main>
</body>
</html>
`;
}
