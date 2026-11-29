// Local-first storage: IndexedDB on this device. No server, no account.
import { BOARD_VERSION, type BoardExport, type Problem } from "./types";
import { forImport } from "./plan";
import { sanitizeSketch } from "./sketch";

const DB = "math-board";
const STORE = "problems";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  return open().then(
    (db) =>
      new Promise((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const r = fn(t.objectStore(STORE));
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
  return all.sort((a, b) => a.createdAt - b.createdAt);
}

export const save = (p: Problem) => tx("readwrite", (s) => s.put(p)).then(() => undefined);
export const remove = (id: string) => tx("readwrite", (s) => s.delete(id)).then(() => undefined);

export function exportBoard(problems: Problem[]): BoardExport {
  return { app: "math-board", version: BOARD_VERSION, exportedAt: new Date().toISOString(), problems };
}

/** Validate an imported file. Results are dropped so every number is recalculated. */
export function parseImport(text: string): Problem[] {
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
  return d.problems.map((p, i) => {
    const ok =
      p && typeof p.id === "string" && typeof p.title === "string" && typeof p.issue === "string" &&
      Array.isArray(p.knowns) && Array.isArray(p.steps) && typeof p.rev === "number" &&
      p.knowns.every((x) => x && typeof x.id === "string" && typeof x.value === "string" && typeof x.unit === "string");
    if (!ok) throw new Error(`Problem ${i + 1} in that file is incomplete.`);
    const now = Date.now();
    return forImport({
      ...p,
      hintsShown: p.hintsShown ?? 0,
      want: p.want ?? "",
      kindId: p.kindId ?? "",
      createdAt: p.createdAt ?? now,
      updatedAt: p.updatedAt ?? now,
      sketch: p.sketch ? sanitizeSketch(p.sketch) : undefined,
    });
  });
}
