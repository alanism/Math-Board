// Talks to the math worker: bounded requests, timeouts, restart on failure.
import { MAX_REQUEST_BYTES, type EngineRequest, type EngineResponse } from "./protocol";

export type EngineStatus =
  | { state: "loading" }
  | { state: "ready"; coldMs: number }
  | { state: "error"; error: string };

type Pending = { resolve: (r: EngineResponse) => void; timer: ReturnType<typeof setTimeout>; rev: string };

const TIMEOUT_MS = 10_000;

export class EngineClient {
  private worker: Worker | null = null;
  private pending = new Map<number, Pending>();
  private nextId = 1;
  private listeners = new Set<(s: EngineStatus) => void>();
  status: EngineStatus = { state: "loading" };
  private started = 0;

  constructor(private makeWorker: () => Worker) {
    this.start();
  }

  private start() {
    this.started = performance.now();
    this.setStatus({ state: "loading" });
    const w = this.makeWorker();
    w.onmessage = (e: MessageEvent) => this.onMessage(e.data);
    w.onerror = (e) => this.setStatus({ state: "error", error: e.message || "The math engine stopped." });
    this.worker = w;
  }

  private restart(reason: string) {
    this.worker?.terminate();
    for (const [id, p] of this.pending) {
      clearTimeout(p.timer);
      p.resolve({ ok: false, rev: p.rev, error: reason });
      this.pending.delete(id);
    }
    this.start();
  }

  private onMessage(msg: { type: string; id?: number; response?: string; error?: string }) {
    if (msg.type === "ready") {
      this.setStatus({ state: "ready", coldMs: Math.round(performance.now() - this.started) });
      return;
    }
    if (msg.type === "boot-error") {
      this.setStatus({ state: "error", error: msg.error ?? "The math engine couldn't start." });
      return;
    }
    const p = msg.id === undefined ? undefined : this.pending.get(msg.id);
    if (!p || msg.id === undefined) return;
    clearTimeout(p.timer);
    this.pending.delete(msg.id);
    if (msg.error || !msg.response) {
      p.resolve({ ok: false, rev: p.rev, error: msg.error ?? "No answer from the math engine." });
      return;
    }
    try {
      p.resolve(JSON.parse(msg.response) as EngineResponse);
    } catch {
      p.resolve({ ok: false, rev: p.rev, error: "The math engine sent something unreadable." });
    }
  }

  private setStatus(s: EngineStatus) {
    this.status = s;
    for (const l of this.listeners) l(s);
  }

  subscribe(fn: (s: EngineStatus) => void): () => void {
    this.listeners.add(fn);
    fn(this.status);
    return () => this.listeners.delete(fn);
  }

  evaluate(request: EngineRequest): Promise<EngineResponse> {
    const text = JSON.stringify(request);
    if (new TextEncoder().encode(text).length > MAX_REQUEST_BYTES) {
      return Promise.resolve({ ok: false, rev: request.rev, error: "This problem is too big for one calculation." });
    }
    return new Promise((resolve) => {
      const id = this.nextId++;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        resolve({ ok: false, rev: request.rev, error: "The calculation took too long, so no number is shown." });
        this.restart("The math engine was restarted.");
      }, TIMEOUT_MS);
      this.pending.set(id, { resolve, timer, rev: request.rev });
      this.worker!.postMessage({ id, request: text });
    });
  }
}

let shared: EngineClient | null = null;

export function engine(): EngineClient {
  shared ??= new EngineClient(() => new Worker(new URL("./worker.ts", import.meta.url), { type: "module", name: new URL(".", document.baseURI).href }));
  return shared;
}
