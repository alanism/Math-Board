/// <reference lib="webworker" />
// Runs the ucc-math wheel inside Pyodide, off the UI thread.
// Everything is loaded from this app's own files: no CDN, works offline once cached.
import type { PyodideInterface } from "pyodide";

declare const self: DedicatedWorkerGlobalScope;

type Run = (request: string) => string;

async function sha256(buf: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function boot(): Promise<Run> {
  // The page passes its own base URL as the worker name, so dev and build resolve the same files.
  const base = self.name;
  const runtime = `${base}pyodide/`;
  const mod = (await import(/* @vite-ignore */ `${runtime}pyodide.mjs`)) as {
    loadPyodide: (opts: { indexURL: string }) => Promise<PyodideInterface>;
  };
  const py = await mod.loadPyodide({ indexURL: runtime });
  const manifest = (await (await fetch(`${base}py/manifest.json`)).json()) as { wheel: string; sha256: string };
  const wheel = await (await fetch(`${base}py/${manifest.wheel}`)).arrayBuffer();
  if ((await sha256(wheel)) !== manifest.sha256) throw new Error("The math engine file is damaged; reload the app.");
  py.unpackArchive(wheel, "wheel");
  const run = py.pyimport("ucc_math").run as Run;
  return (request) => String(run(request));
}

const ready = boot();
ready.then(
  () => self.postMessage({ type: "ready" }),
  (err: unknown) => self.postMessage({ type: "boot-error", error: String(err) }),
);

self.onmessage = async (event: MessageEvent<{ id: number; request: string }>) => {
  const { id, request } = event.data;
  try {
    const run = await ready;
    self.postMessage({ type: "result", id, response: run(request) });
  } catch (err) {
    self.postMessage({ type: "result", id, error: String(err) });
  }
};
