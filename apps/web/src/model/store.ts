// Local-first storage: IndexedDB on this device. No server, no account.
import type { OpName } from "../engine/protocol";
import { BOARD_VERSION, type BoardExport, type PlanStep, type Problem } from "./types";
import { forImport } from "./plan";
import { sanitizeFromTest, type Sitting } from "./results";
import { sanitizeSketch } from "./sketch";
import { sanitizeAttachments } from "./attach";
import { sanitizeKept, withOriginals } from "./whatif";

const DB = "math-board";
const STORE = "problems";
const SETTINGS = "settings"; // keys and preferences live here, never in exports

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 2);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "id" });
      if (!db.objectStoreNames.contains(SETTINGS)) db.createObjectStore(SETTINGS);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void, store = STORE): Promise<T | undefined> {
  return open().then(
    (db) =>
      new Promise((resolve, reject) => {
        const t = db.transaction(store, mode);
        const r = fn(t.objectStore(store));
        t.oncomplete = () => {
          db.close();
          resolve(r ? r.result : undefined);
        };
        t.onerror = () => reject(t.error);
      }),
  );
}

export async function loadAll(): Promise<Problem[]> {
  const all = ((await tx("readonly", (s) => s.getAll())) as Problem[] | undefined) ?? [];
  // Saved results are never trusted on open: the engine may have changed since. Recalculate.
  // Boards from before originals were kept: the numbers on them are the original.
  return all.map((p) => ({ ...p, knowns: withOriginals(p.knowns), result: undefined, error: undefined })).sort((a, b) => a.createdAt - b.createdAt);
}

export const getSetting = <T>(key: string) => tx<T>("readonly", (s) => s.get(key) as IDBRequest<T>, SETTINGS);
export const putSetting = (key: string, value: unknown) => tx("readwrite", (s) => s.put(value, key), SETTINGS).then(() => undefined);

// Assessment results stay beside the settings: on this device, never in a Math Board export.
const RESULTS = "assessment-results";
export async function loadSittings(): Promise<Sitting[]> {
  const v = await getSetting<Sitting[]>(RESULTS);
  return Array.isArray(v) ? v : [];
}
export const saveSittings = (list: Sitting[]) => putSetting(RESULTS, list);

export const save = (p: Problem) => tx("readwrite", (s) => s.put(p)).then(() => undefined);
export const remove = (id: string) => tx("readwrite", (s) => s.delete(id)).then(() => undefined);

export function exportBoard(problems: Problem[]): BoardExport {
  return { app: "math-board", version: BOARD_VERSION, exportedAt: new Date().toISOString(), problems };
}

const MAX_FILE = 5_000_000; // characters; a real board is a few hundred KB at most
const MAX_PROBLEMS = 500;
const cut = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : v);

/** A step with every part the board reads, or nothing: a damaged one would stop the board from opening. */
function sanitizeStep(raw: unknown): PlanStep | null {
  const s = raw as Partial<PlanStep> | null;
  if (!s || typeof s !== "object" || typeof s.id !== "string" || typeof s.op !== "string" || !s.inputs || typeof s.inputs !== "object") return null;
  const inputs = Object.entries(s.inputs).slice(0, 8);
  if (!inputs.every(([, v]) => typeof v === "string" || (Array.isArray(v) && v.length <= 32 && v.every((x) => typeof x === "string")))) return null;
  const params = Object.entries(s.params ?? {}).filter((e): e is [string, string] => typeof e[1] === "string");
  return {
    id: s.id.slice(0, 40),
    op: s.op as OpName, // the engine refuses one it doesn't have
    label: String(cut(s.label, 200) ?? ""),
    inputs: Object.fromEntries(inputs),
    ...(params.length ? { params: Object.fromEntries(params.slice(0, 8).map(([k, v]) => [k, v.slice(0, 200)])) } : {}),
  };
}

/** Validate an imported file. Results are dropped so every number is recalculated. */
export function parseImport(text: string): Problem[] {
  if (text.length > MAX_FILE) throw new Error("That file is too big to be a Math Board export.");
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("That file isn't a Math Board export.");
  }
  const d = data as Partial<BoardExport>;
  if (d.app !== "math-board" || d.version !== BOARD_VERSION || !Array.isArray(d.problems)) {
    throw new Error("That file isn't a Math Board export this version can read.");
  }
  if (d.problems.length > MAX_PROBLEMS) throw new Error(`That file has more than ${MAX_PROBLEMS} problems.`);
  return d.problems.map((p, i) => {
    const ok =
      p && typeof p.id === "string" && typeof p.title === "string" && typeof p.issue === "string" &&
      Array.isArray(p.knowns) && Array.isArray(p.steps) && typeof p.rev === "number" &&
      p.knowns.length <= 32 && p.steps.length <= 12 &&
      p.knowns.every((x) => x && typeof x.id === "string" && typeof x.value === "string" && typeof x.unit === "string");
    const steps = ok ? p.steps.map(sanitizeStep) : [];
    if (!ok || steps.includes(null)) throw new Error(`Problem ${i + 1} in that file is incomplete.`);
    const now = Date.now();
    return forImport({
      ...p,
      title: cut(p.title, 200) as string,
      issue: cut(p.issue, 4000) as string,
      knowns: withOriginals(
        p.knowns.map((k) => ({
          ...k,
          id: k.id.slice(0, 40),
          label: String(cut(k.label, 80) ?? ""),
          value: k.value.slice(0, 40),
          unit: k.unit.slice(0, 24),
          assumed: k.assumed === true || undefined,
          original: typeof k.original === "string" ? k.original.slice(0, 40) : undefined,
          source: typeof k.source === "string" ? k.source.slice(0, 200) : undefined,
        })),
      ),
      steps: steps as PlanStep[],
      kept: sanitizeKept(p.kept),
      attachments: sanitizeAttachments(p.attachments),
      fromTest: sanitizeFromTest(p.fromTest),
      yourAnswer: cut(p.yourAnswer, 200) as string | undefined,
      hintsShown: p.hintsShown ?? 0,
      want: String(cut(p.want, 200) ?? ""),
      kindId: p.kindId ?? "",
      createdAt: p.createdAt ?? now,
      updatedAt: p.updatedAt ?? now,
      sketch: p.sketch ? sanitizeSketch(p.sketch) : undefined,
      notes: Array.isArray(p.notes)
        ? p.notes
            .filter((n) => n && typeof n.text === "string")
            .slice(0, 100)
            .map((n) => ({ id: String(n.id), text: n.text.slice(0, 4000), mode: String(n.mode ?? ""), model: String(n.model ?? ""), at: Number(n.at) || now }))
        : undefined,
    });
  });
}
