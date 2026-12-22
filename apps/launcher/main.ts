// Math Board launcher: runs Math Board from this computer, for this computer and for an iPad on
// the same Wi-Fi. Nothing is hosted anywhere and nothing is stored here but the app's files and
// this computer's certificate authority; every problem stays on the device that made it.
//
//   http://localhost:4747/           this computer (a secure address for the browser already)
//   http://<name>.local:4747/        on Wi-Fi: the iPad setup page and profile, nothing else
//   https://<name>.local:4748/       on Wi-Fi: Math Board for the iPad, once it trusts this computer
//
// The ports are fixed on purpose: an iPad keeps its problems under the exact address it
// installed from, so the address must not change between runs.

import { join, normalize, SEPARATOR } from "@std/path";
import { createAuthority, createServerCert, fingerprint, type Pem } from "./certs.ts";
import { profile, qrSvg, qrText, setupPage } from "./setup.ts";

export const HTTP_PORT = Number(Deno.env.get("MB_HTTP_PORT") ?? 4747);
export const HTTPS_PORT = Number(Deno.env.get("MB_HTTPS_PORT") ?? 4748);
export const APP_DIR = Deno.env.get("MB_APP_DIR") ?? join(import.meta.dirname!, "..", "web", "dist");

// ---- where this computer keeps its authority --------------------------------------
export function dataDir(): string {
  const home = Deno.env.get("HOME") ?? Deno.env.get("USERPROFILE") ?? ".";
  if (Deno.env.get("MB_DATA_DIR")) return Deno.env.get("MB_DATA_DIR")!;
  if (Deno.build.os === "darwin") return join(home, "Library", "Application Support", "Math Board");
  if (Deno.build.os === "windows") return join(Deno.env.get("APPDATA") ?? home, "Math Board");
  return join(Deno.env.get("XDG_DATA_HOME") ?? join(home, ".local", "share"), "math-board");
}

async function readOrCreateAuthority(dir: string, computer: string): Promise<Pem> {
  const certPath = join(dir, "authority.pem"), keyPath = join(dir, "authority-key.pem");
  try {
    return { cert: await Deno.readTextFile(certPath), key: await Deno.readTextFile(keyPath) };
  } catch {
    await Deno.mkdir(dir, { recursive: true, mode: 0o700 });
    const ca = await createAuthority(computer);
    await Deno.writeTextFile(keyPath, ca.key, { mode: 0o600 });
    await Deno.writeTextFile(certPath, ca.cert, { mode: 0o644 });
    return ca;
  }
}

// ---- this computer's names on the home network --------------------------------------
async function run(cmd: string, args: string[]): Promise<string | null> {
  try {
    const out = await new Deno.Command(cmd, { args, stdout: "piped", stderr: "null" }).output();
    return out.success ? new TextDecoder().decode(out.stdout).trim() : null;
  } catch {
    return null;
  }
}

/** The name an iPad can reach: macOS's LocalHostName, or the host name (avahi on Linux; Windows
 *  10 and later answer for their own .local name). */
export async function computerName(): Promise<string> {
  const mac = Deno.build.os === "darwin" ? await run("scutil", ["--get", "LocalHostName"]) : null;
  const raw = mac || Deno.hostname();
  return raw.replace(/\.local\.?$/i, "").toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/^-+|-+$/g, "") || "math-board";
}

export function wifiAddresses(): string[] {
  return Deno.networkInterfaces()
    .filter((i) => i.family === "IPv4" && !i.address.startsWith("127."))
    .map((i) => i.address);
}

// ---- serving the app ----------------------------------------------------------------
const TYPES: Record<string, string> = {
  html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", mjs: "text/javascript; charset=utf-8",
  css: "text/css; charset=utf-8", json: "application/json", webmanifest: "application/manifest+json",
  svg: "image/svg+xml", png: "image/png", webp: "image/webp", woff2: "font/woff2", wasm: "application/wasm",
  zip: "application/zip", whl: "application/octet-stream", txt: "text/plain; charset=utf-8", ico: "image/x-icon",
};
const SECURITY = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "microphone=(self), camera=(), geolocation=()",
  "X-Frame-Options": "DENY",
  "Content-Security-Policy": "frame-ancestors 'none'",
};

/** A file from the built app, or null. Only files inside the app folder are ever served. */
export async function appFile(pathname: string, root = APP_DIR): Promise<Response | null> {
  let path: string;
  try {
    path = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (path.includes("\0")) return null;
  if (path.endsWith("/")) path += "index.html";
  const file = normalize(join(root, path));
  if (!file.startsWith(normalize(root) + SEPARATOR)) return null;
  let body: Uint8Array<ArrayBuffer>;
  try {
    body = (await Deno.readFile(file)) as Uint8Array<ArrayBuffer>;
  } catch {
    return null;
  }
  const ext = file.split(".").pop()!.toLowerCase();
  const hashed = /\/assets\//.test(path) || /-[A-Za-z0-9_-]{8}\.\w+$/.test(path);
  const fresh = ext === "html" || path === "/sw.js" || path.endsWith(".webmanifest") || path.endsWith("manifest.json");
  return new Response(body, {
    headers: {
      "Content-Type": TYPES[ext] ?? "application/octet-stream",
      "Cache-Control": fresh ? "no-cache" : hashed ? "public, max-age=31536000, immutable" : "public, max-age=3600",
      ...SECURITY,
    },
  });
}

const isLoopback = (host: string) => host === "127.0.0.1" || host === "::1" || host === "::ffff:127.0.0.1";
const notFound = () => new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain", ...SECURITY } });

export interface Launch {
  computer: string;
  appUrl: string; // https, for the iPad
  setupUrl: string; // http, the iPad's first stop
  localUrl: string; // this computer
  profileName: string;
  ca: Pem;
}

/** One handler for both ports. This computer gets the app (and launcher.json for "Use on iPad");
 *  the Wi-Fi gets the setup page on http and the app on https. */
export function handler(l: Launch, secure: boolean) {
  return async (req: Request, info: Deno.ServeHandlerInfo): Promise<Response> => {
    if (req.method !== "GET" && req.method !== "HEAD") return new Response("Method not allowed", { status: 405 });
    const url = new URL(req.url);
    const local = isLoopback((info.remoteAddr as Deno.NetAddr).hostname);

    if (local && url.pathname === "/launcher.json") {
      return Response.json(
        { computer: l.computer, setupUrl: l.setupUrl, appUrl: l.appUrl, profile: l.profileName },
        { headers: { "Cache-Control": "no-store", ...SECURITY } },
      );
    }
    if (local && url.pathname === "/ipad-qr.svg") {
      return new Response(qrSvg(l.setupUrl), { headers: { "Content-Type": "image/svg+xml", "Cache-Control": "no-store", ...SECURITY } });
    }
    if (!secure && !local) {
      // The Wi-Fi on plain http: only the setup page and the profile, never the app itself, so an
      // iPad can't install a copy that would lack offline use and the microphone.
      if (url.pathname === "/profile.mobileconfig") {
        return new Response(await profile(l.ca.cert, l.computer), {
          headers: { "Content-Type": "application/x-apple-aspen-config", "Content-Disposition": `attachment; filename="Math Board on ${l.computer}.mobileconfig"`, ...SECURITY },
        });
      }
      if (url.pathname === "/") {
        return new Response(setupPage({ computer: l.computer, appUrl: l.appUrl, profileUrl: "/profile.mobileconfig" }), {
          headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'", ...Object.fromEntries(Object.entries(SECURITY).filter(([k]) => k !== "Content-Security-Policy")) },
        });
      }
      return Response.redirect(new URL("/", url), 302);
    }
    return (await appFile(url.pathname)) ?? notFound();
  };
}

// ---- start ------------------------------------------------------------------------
async function alreadyRunning(): Promise<boolean> {
  try {
    const r = await fetch(`http://localhost:${HTTP_PORT}/launcher.json`, { signal: AbortSignal.timeout(800) });
    await r.body?.cancel();
    return r.ok;
  } catch {
    return false;
  }
}

function openBrowser(url: string) {
  const cmd = Deno.build.os === "darwin" ? ["open", url] : Deno.build.os === "windows" ? ["explorer", url] : ["xdg-open", url];
  try {
    new Deno.Command(cmd[0], { args: cmd.slice(1), stdout: "null", stderr: "null" }).spawn();
  } catch {
    /* no browser opener: the address is printed below */
  }
}

export async function main(args = Deno.args) {
  const open = !args.includes("--no-open");
  const localUrl = `http://localhost:${HTTP_PORT}/`;
  if (await alreadyRunning()) {
    console.log(`Math Board is already running: ${localUrl}`);
    if (open) openBrowser(localUrl);
    return;
  }
  try {
    await Deno.stat(join(APP_DIR, "index.html"));
  } catch {
    throw new Error(`Math Board's files are missing (${APP_DIR}). Build the app first: npm run build`);
  }

  const computer = await computerName();
  const host = `${computer}.local`;
  const ca = await readOrCreateAuthority(dataDir(), computer);
  const ips = wifiAddresses();
  const server = await createServerCert(ca, ["localhost", host], ["127.0.0.1", ...ips]);
  const l: Launch = {
    computer,
    appUrl: `https://${host}:${HTTPS_PORT}/`,
    setupUrl: `http://${host}:${HTTP_PORT}/`,
    localUrl,
    profileName: `Math Board on ${computer}`,
    ca,
  };

  // "::" listens on IPv6 and IPv4 together, since a .local name often resolves to IPv6 first;
  // where IPv6 is switched off, IPv4 alone.
  // Windows keeps the two apart, so there it's IPv4 first and IPv6 beside it when it's there.
  const listen = (port: number, h: ReturnType<typeof handler>, tls?: { cert: string; key: string }) => {
    if (Deno.build.os === "windows") {
      const v4 = Deno.serve({ port, hostname: "0.0.0.0", onListen: () => {}, ...tls }, h);
      try {
        Deno.serve({ port, hostname: "::", onListen: () => {}, ...tls }, h);
      } catch {
        /* no IPv6 here */
      }
      return v4;
    }
    try {
      return Deno.serve({ port, hostname: "::", onListen: () => {}, ...tls }, h);
    } catch (err) {
      if (err instanceof Deno.errors.AddrInUse) throw err;
      return Deno.serve({ port, hostname: "0.0.0.0", onListen: () => {}, ...tls }, h);
    }
  };
  try {
    listen(HTTP_PORT, handler(l, false));
    listen(HTTPS_PORT, handler(l, true), { cert: server.cert, key: server.key });
  } catch (err) {
    if (err instanceof Deno.errors.AddrInUse) {
      throw new Error(`Port ${HTTP_PORT} or ${HTTPS_PORT} is in use by another program. Math Board needs both, always the same ones, so an iPad keeps its problems.`);
    }
    throw err;
  }

  const fp = await fingerprint(ca.cert);
  console.log(`
  Math Board is running on ${computer}.

  On this computer:  ${localUrl}
  On an iPad:        ${l.setupUrl}   (same Wi-Fi; scan the code below with the iPad camera)

${qrText(l.setupUrl).replace(/^/gm, "  ")}

  The iPad page walks through a one-time setup. After that, Math Board runs on the iPad
  by itself. Covered addresses: ${server.names.join(", ")}
  Certificate fingerprint (SHA-256): ${fp.match(/.{2}/g)!.join(":").slice(0, 47)}…

  Leave this window open while you use Math Board here. Close it to stop.
`);
  if (open) openBrowser(localUrl);
}

/** On Windows the window closes with the program, so a problem waits there to be read. */
async function start() {
  try {
    await main();
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    if (Deno.build.os === "windows" && Deno.stdin.isTerminal()) prompt("\nPress Enter to close.");
    Deno.exit(1);
  }
}

if (import.meta.main) await start();
