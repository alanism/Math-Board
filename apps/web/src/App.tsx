import { useCallback, useEffect, useRef, useState } from "react";
import { engine, type EngineStatus } from "./engine/client";
import { applyResponse, edit, revKey, stateOf, toRequest } from "./model/plan";
import { exportBoard, loadAll, loadSittings, parseImport, remove, save, saveSittings } from "./model/store";
import { isResults, practised, readResults, toProblem, withSitting, type Sitting } from "./model/results";
import { isBoardLink, readBoardLink } from "./model/link";
import { setUp } from "./model/setup";
import { FRAMES, STARTERS, fromFrame, newId, type Frame } from "./model/templates";
import type { FromTest, Problem } from "./model/types";
import { Board } from "./ui/Board";
import { MascotAvatar, MascotPicker, ModeSwitch } from "./ui/MascotBar";
import { InstallDialog } from "./ui/InstallDialog";
import { ResultsDialog } from "./ui/ResultsDialog";
import { DeskButton, DeskPicker } from "./ui/DeskPicker";
import { MoreMenu } from "./ui/MoreMenu";
import { IpadDialog, useLauncher } from "./ui/IpadDialog";
import { StartDialog, type StartRequest } from "./ui/StartDialog";
import { TalkButton } from "./ui/TalkButton";
import type { AutoStart } from "./ui/TutorPanel";
import { applyDesk } from "./model/desk";
import { applyUpdate, hasUpdate, isInstalled, onPwaChange } from "./pwa";
import { DEFAULT_SETTINGS, loadSettings, saveSettings, type AiSettings } from "./tutor/keys";
import { EditionContext, type Edition } from "./edition/edition";

// Development runs effects twice (StrictMode): load, and seed a first visit, only once.
let boardLoad: Promise<Problem[]> | null = null;
const loadBoard = () =>
  (boardLoad ??= loadAll().then(async (stored) => {
    if (stored.length) return stored;
    const list = STARTERS.map((id) => fromFrame(FRAMES.find((f) => f.id === id)!));
    await Promise.all(list.map(save));
    return list;
  }));

const WARMUP = fromFrame(FRAMES[0]); // recipe: 300 g for 4 → 450 g for 6
const RECALC_MS = 40; // a change is recalculated at most this long after it's made

export function App({ edition }: { edition: Edition }) {
  const [problems, setProblems] = useState<Problem[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [status, setStatus] = useState<EngineStatus>({ state: "loading" });
  const [engineChecked, setEngineChecked] = useState(false);
  const [swReady, setSwReady] = useState(false);
  const [picking, setPicking] = useState(false); // New problem: talk, type, attach
  const [pickingShape, setPickingShape] = useState(false); // or a common shape
  const [autoStart, setAutoStart] = useState<(AutoStart & { id: string }) | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [settings, setSettings] = useState<AiSettings>(DEFAULT_SETTINGS);
  const [keysOpen, setKeysOpen] = useState(false);
  const [pickingMascot, setPickingMascot] = useState(false);
  const [installOpen, setInstallOpen] = useState(false);
  const [pickingDesk, setPickingDesk] = useState(false);
  const [ipadOpen, setIpadOpen] = useState(false);
  const [resultsOpen, setResultsOpen] = useState(false);
  const [sittings, setSittings] = useState<Sitting[]>([]); // assessment results brought in
  useEffect(() => void loadSittings().then(setSittings), []);
  const launcher = useLauncher(); // set when the Math Board launcher serves this app on this computer
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [fresh, setFresh] = useState<string | null>(null); // a problem just added: it drops onto the desk
  const [, setPwaTick] = useState(0);
  useEffect(() => onPwaChange(() => setPwaTick((n) => n + 1)), []);
  const changeSettings = (change: Partial<AiSettings>) =>
    setSettings((s) => {
      const next = { ...s, ...change };
      void saveSettings(next);
      return next;
    });
  const undoStack = useRef<Problem[]>([]);
  const redoStack = useRef<Problem[]>([]);
  const inFlight = useRef(new Set<string>());
  const waitingSince = useRef(new Map<string, number>()); // problem id → first change not yet sent

  // Load the board from this device; first visit gets the starter problems.
  // A board in the address (from the connector for coding tools) is added beside them.
  useEffect(() => {
    const addFromLink = async () => {
      const { hash, pathname, search } = window.location;
      if (!isBoardLink(hash)) return;
      window.history.replaceState(null, "", pathname + search); // once: a reload must not add it again
      try {
        const added = await readBoardLink(hash);
        await Promise.all(added.map(save));
        setProblems((list) => [...(list ?? []), ...added]);
        setSelected(added[0].id);
        setFresh(added[0].id);
        setNotice(added.length === 1 ? `Added "${added[0].title}" from a link.` : `Added ${added.length} problems from a link.`);
      } catch (err) {
        setNotice(err instanceof Error ? err.message : String(err));
      }
    };
    void loadBoard().then((list) => {
      setProblems(list);
      setSelected(list[0]?.id ?? null);
      void addFromLink();
      window.addEventListener("hashchange", addFromLink);
    });
    return () => window.removeEventListener("hashchange", addFromLink);
  }, []);

  useEffect(() => {
    void loadSettings().then((s) => {
      setSettings(s);
      setSettingsLoaded(true);
    });
  }, []);

  // Only after the saved settings load, so the default desk never flashes over the chosen one.
  useEffect(() => {
    if (settingsLoaded) applyDesk(settings.desk);
  }, [settingsLoaded, settings.desk]);

  // Engine status, plus one known calculation before we call it ready.
  useEffect(
    () =>
      engine().subscribe((s) => {
        setStatus(s);
        if (s.state === "ready") {
          engine()
            .evaluate(toRequest(WARMUP))
            .then((r) => setEngineChecked(r.ok && r.answer.value === "450"));
        }
      }),
    [],
  );

  // "Ready offline" only when the service worker controls the page AND the engine has calculated.
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const check = () => setSwReady(!!navigator.serviceWorker.controller);
    check();
    navigator.serviceWorker.addEventListener("controllerchange", check);
    return () => navigator.serviceWorker.removeEventListener("controllerchange", check);
  }, []);

  // Recalculate every problem whose inputs changed. Stale answers are discarded by revision.
  // Changes made in quick succession share one calculation, sent at most RECALC_MS after the
  // first of them, so while a number is being dragged the picture keeps up with the hand
  // instead of waiting for it to stop.
  useEffect(() => {
    if (!problems || status.state !== "ready") return;
    const timers: { t: ReturnType<typeof setTimeout>; key: string; sent: { v: boolean } }[] = [];
    for (const p of problems) {
      if (stateOf(p).state !== "pending") continue;
      const key = revKey(p);
      if (inFlight.current.has(key)) continue;
      inFlight.current.add(key);
      const sent = { v: false };
      const since = waitingSince.current.get(p.id) ?? Date.now();
      waitingSince.current.set(p.id, since);
      const t = setTimeout(() => {
        sent.v = true;
        waitingSince.current.delete(p.id);
        engine()
          .evaluate(toRequest(p))
          .then((resp) => {
            inFlight.current.delete(key);
            setProblems((list) => {
              if (!list) return list;
              return list.map((q) => {
                if (q.id !== p.id) return q;
                const next = applyResponse(q, resp);
                if (next !== q) void save(next);
                return next;
              });
            });
          });
      }, Math.max(0, RECALC_MS - (Date.now() - since)));
      timers.push({ t, key, sent });
    }
    return () => {
      for (const { t, key, sent } of timers) {
        if (sent.v) continue; // already computing; its answer is filtered by revision
        clearTimeout(t);
        inFlight.current.delete(key);
      }
    };
  }, [problems, status.state]);

  const update = useCallback((id: string, fn: (p: Problem) => Problem, undoable: boolean) => {
    setProblems((list) => {
      if (!list) return list;
      return list.map((p) => {
        if (p.id !== id) return p;
        const next = fn(p);
        if (undoable) {
          undoStack.current.push(p);
          if (undoStack.current.length > 200) undoStack.current.shift();
          redoStack.current = [];
        }
        void save(next);
        return next;
      });
    });
  }, []);

  const restore = useCallback((from: React.RefObject<Problem[]>, to: React.RefObject<Problem[]>) => {
    const snap = from.current.pop();
    if (!snap) return;
    setProblems((list) => {
      if (!list) return list;
      const current = list.find((p) => p.id === snap.id);
      if (current) to.current.push(current);
      // A restored snapshot with different inputs gets a fresh revision, so it is recalculated rather than trusted.
      const sameInputs = current && JSON.stringify([current.knowns, current.steps]) === JSON.stringify([snap.knowns, snap.steps]);
      const next = sameInputs
        ? { ...snap, rev: current.rev, result: current.result, error: current.error, updatedAt: Date.now() }
        : { ...snap, rev: (current?.rev ?? snap.rev) + 1, updatedAt: Date.now() };
      void save(next);
      setSelected(snap.id);
      // Undoing a delete puts the problem back in its place in the list.
      if (!current) return [...list, next].sort((a, b) => a.createdAt - b.createdAt);
      return list.map((p) => (p.id === snap.id ? next : p));
    });
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest?.("input, textarea")) return; // let text fields undo their own typing
      const mod = e.ctrlKey || e.metaKey;
      if (!mod || e.key.toLowerCase() !== "z") return;
      e.preventDefault();
      if (e.shiftKey) restore(redoStack, undoStack);
      else restore(undoStack, redoStack);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [restore]);

  /** A problem started by talking, typing or showing: no plan yet; the companion sets it up. */
  const startProblem = (r: StartRequest) => {
    const base = fromFrame(FRAMES[0]);
    const words = r.text.replace(/\s+/g, " ").split(/(?<=[.?!])\s/)[0].split(" ").slice(0, 7).join(" ").replace(/[.?!,;:]+$/, "");
    const p: Problem = {
      ...base,
      id: newId(),
      title: words || (r.homework ? "Homework" : r.attachments.length ? "From a photo" : "New problem"),
      kindId: r.homework ? "talk-homework" : "talk", // not a starter id: no starter note on the issue card
      issue: r.text,
      knowns: [],
      want: "",
      steps: [],
      sketch: undefined,
      attachments: r.attachments.length ? r.attachments : undefined,
      ...r.setup,
    };
    void save(p);
    setProblems((list) => [...(list ?? []), p]);
    setSelected(p.id);
    setFresh(p.id);
    if (r.setup) return; // nothing left to ask
    if (edition.canType(settings) || (r.voice && edition.canTalk(settings))) setAutoStart({ id: p.id, mode: r.homework ? "homework" : "start", voice: r.voice });
  };

  const keepSittings = (list: Sitting[]) => {
    setSittings(list);
    void saveSittings(list);
  };

  /** A missed test question goes on the board once; opening it again goes back to that one. */
  const openMissed = (q: FromTest) => {
    const already = problems?.find((p) => p.fromTest?.id === q.id);
    if (already) return setSelected(already.id);
    const p = toProblem(q, newId());
    void save(p);
    setProblems((list) => [...(list ?? []), p]);
    setSelected(p.id);
    setFresh(p.id);
    // When its words or picture say exactly what to work out, the plan is there without asking.
    void setUp(q, (r) => engine().evaluate(r)).then((s) => {
      if (s) update(p.id, (cur) => (cur.steps.length || cur.knowns.length ? cur : edit(cur, s)), false);
    });
  };

  const addProblem = (frame: Frame) => {
    const p = fromFrame(frame);
    void save(p);
    setProblems((list) => [...(list ?? []), p]);
    setSelected(p.id);
    setFresh(p.id);
    setPicking(false);
    setPickingShape(false);
  };

  const deleteProblem = (id: string) => {
    const p = problems?.find((x) => x.id === id);
    if (!p) return;
    undoStack.current.push(p);
    void remove(id);
    const rest = (problems ?? []).filter((x) => x.id !== id);
    setProblems(rest);
    setSelected(rest[0]?.id ?? null);
    setNotice(`Deleted "${p.title}". Press Ctrl+Z to bring it back.`);
  };

  const doExport = () => {
    const blob = new Blob([JSON.stringify(exportBoard(problems ?? []), null, 1)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `math-board-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const doImport = async (file: File) => {
    try {
      const text = await file.text();
      if (isResults(text)) {
        keepSittings(withSitting(sittings, readResults(text)));
        setResultsOpen(true);
        return;
      }
      const incoming = parseImport(text);
      await Promise.all(incoming.map(save));
      setProblems((list) => {
        const ids = new Set(incoming.map((p) => p.id));
        return [...(list ?? []).filter((p) => !ids.has(p.id)), ...incoming];
      });
      setNotice(`Imported ${incoming.length} problem${incoming.length === 1 ? "" : "s"}. Every number is being recalculated.`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : String(err));
    }
  };

  const current = problems?.find((p) => p.id === selected) ?? null;
  const extras = (
    <>
      {launcher && (
        <button type="button" className="btn" onClick={() => setIpadOpen(true)} title={`Open Math Board on an iPad from ${launcher.computer}`}>
          Use on iPad
        </button>
      )}
      <DeskButton current={settings.desk} onOpen={() => setPickingDesk(true)} />
      {edition.installable && !isInstalled() && (
        <button type="button" className="btn" onClick={() => setInstallOpen(true)}>Install</button>
      )}
      <button type="button" className="btn" onClick={() => setResultsOpen(true)} title="Bring in results from a UCC math assessment and work on what was missed">Test results</button>
      <button type="button" className="btn" onClick={doExport} disabled={!problems?.length}>Export</button>
      <label className="btn">
        Import
        <input
          type="file"
          accept="application/json,text/plain,.json,.txt"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = ""; // the same file can be chosen again
            if (f) void doImport(f);
          }}
        />
      </label>
    </>
  );
  const engineLabel =
    status.state === "loading"
      ? "Loading the math engine…"
      : status.state === "error"
        ? "Math engine problem"
        : swReady && engineChecked && edition.installable
          ? "Ready offline"
          : engineChecked
            ? "Math engine ready"
            : "Checking the math engine…";

  return (
    <EditionContext.Provider value={edition}>
    <div className="app">
      <header className="topbar">
        <MascotAvatar settings={settings} onPick={() => setPickingMascot(true)} />
        <h1 className="brand">Math Board</h1>
        <span className={`status status-${status.state}`} role="status" title={status.state === "ready" ? `${engineLabel} · started in ${status.coldMs} ms` : status.state === "error" ? status.error : engineLabel}>
          <span key={engineLabel} className="status-text">{engineLabel}</span>
        </span>
        {edition.modes && <ModeSwitch mode={settings.mode} onChange={(mode) => changeSettings({ mode })} />}
        <div className="topbar-actions">
          <TalkButton
            settings={settings}
            onNeedKey={() => setKeysOpen(true)}
            onNoProblem={() => startProblem({ text: "", attachments: [], homework: false, voice: true })}
          />
          {hasUpdate() && (
            <button type="button" className="btn update" onClick={() => void applyUpdate()} title="A new version of Math Board is ready">
              Update ready · reload
            </button>
          )}
          <button type="button" className="btn btn-primary" onClick={() => setPicking(true)}>New problem</button>
          <edition.SetupButton settings={settings} onOpen={() => setKeysOpen(true)} />
          {/* Desk, Install, Test results, Export and Import: inline on a desktop, under More on an iPad */}
          <div className="topbar-extra">{extras}</div>
          <MoreMenu>{extras}</MoreMenu>
        </div>
      </header>

      {notice && (
        <p className="notice" role="status">
          {notice} <button type="button" className="linkish" onClick={() => setNotice(null)}>Dismiss</button>
        </p>
      )}

      <div className="layout">
        <nav className="problem-list" aria-label="Problems">
          {(problems ?? []).map((p) => {
            const s = stateOf(p).state;
            return (
              <div key={p.id} className={`problem-item${p.id === selected ? " is-selected" : ""}${p.id === fresh ? " is-fresh" : ""}`}>
                <button type="button" onClick={() => setSelected(p.id)} aria-current={p.id === selected}>
                  <span className="problem-title">{p.title || "Untitled"}</span>
                  <span className="problem-meta">
                    {s === "empty"
                      ? `${p.fromTest ? "from a test" : "just started"}${p.attachments?.length ? ` · ${p.attachments.length} attached` : ""}`
                      : `${p.steps.length > 1 ? `${p.steps.length} steps` : "one step"} · ${s === "verified" ? "checked" : s === "partial" ? "a number to fill in" : s === "pending" ? "working…" : "needs a fix"}${p.kept?.length ? ` · ${p.kept.length} kept` : ""}`}
                  </span>
                </button>
                <button type="button" className="delete" aria-label={`Delete ${p.title}`} onClick={() => deleteProblem(p.id)}>×</button>
              </div>
            );
          })}
        </nav>

        <main className="desk">
          {current ? (
            <Board
              key={current.id}
              problem={current}
              onEdit={(change, undoable = true) => update(current.id, (p) => edit(p, change), undoable)}
              onView={(change) => update(current.id, (p) => ({ ...p, ...change, updatedAt: Date.now() }), false)}
              onSketch={(sketch) => update(current.id, (p) => ({ ...p, sketch, updatedAt: Date.now() }), true)}
              onKeep={(change) => update(current.id, (p) => ({ ...p, ...change, updatedAt: Date.now() }), true)}
              autoStart={autoStart?.id === current.id ? autoStart : null}
              onAutoStartDone={() => setAutoStart(null)}
              onAttach={(fn, undoable) => update(current.id, (p) => ({ ...p, attachments: fn(p.attachments ?? []), updatedAt: Date.now() }), undoable)}
              settings={settings}
              onOpenKeys={() => setKeysOpen(true)}
            />
          ) : problems ? (
            <p className="empty">Start with <button type="button" className="linkish" onClick={() => setPicking(true)}>a new problem</button>.</p>
          ) : null}
        </main>
      </div>

      {picking && <StartDialog settings={settings} onStart={startProblem} onShapes={() => setPickingShape(true)} onClose={() => setPicking(false)} />}
      {pickingShape && <FramePicker onPick={addProblem} onClose={() => setPickingShape(false)} />}
      {resultsOpen && (
        <ResultsDialog
          sittings={sittings}
          onBoard={(q) => {
            const p = problems?.find((x) => x.fromTest?.id === q.id);
            const got = p && practised(p);
            return got === "solved" ? "solved in practice: try a fresh one" : got === "looked" ? "worked through: try a fresh one" : p ? "on your board" : "";
          }}
          onAdd={(s) => keepSittings(withSitting(sittings, s))}
          onRemove={(id) => keepSittings(sittings.filter((s) => s.id !== id))}
          onOpen={openMissed}
          onClose={() => setResultsOpen(false)}
        />
      )}
      {installOpen && <InstallDialog onClose={() => setInstallOpen(false)} />}
      {ipadOpen && launcher && <IpadDialog info={launcher} onClose={() => setIpadOpen(false)} />}
      {pickingDesk && <DeskPicker current={settings.desk} onPick={(desk) => changeSettings({ desk })} onClose={() => setPickingDesk(false)} />}
      {pickingMascot && <MascotPicker current={settings.mascot} onPick={(mascot) => changeSettings({ mascot })} onClose={() => setPickingMascot(false)} />}
      {keysOpen && (
        <edition.SetupDialog
          settings={settings}
          onSave={(s) => {
            setSettings(s);
            void saveSettings(s);
          }}
          onClose={() => setKeysOpen(false)}
        />
      )}
    </div>
    </EditionContext.Provider>
  );
}

function FramePicker({ onPick, onClose }: { onPick: (f: Frame) => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const families = [...new Set(FRAMES.map((f) => f.family))];
  return (
    <dialog ref={ref} className="picker" onClose={onClose} aria-label="What kind of problem is it?">
      <h2>What kind of problem is it?</h2>
      <p className="picker-sub">Pick the closest shape. You can change every number and word after.</p>
      {families.map((fam) => (
        <section key={fam}>
          <h3>{fam}</h3>
          <div className="frames">
            {FRAMES.filter((f) => f.family === fam).map((f) => (
              <button key={f.id} type="button" className="frame-card" onClick={() => onPick(f)}>
                <strong>{f.name}</strong>
                <span>{f.question}</span>
                <small>{f.steps.length > 1 ? `${f.steps.length} steps` : "one step"}</small>
              </button>
            ))}
          </div>
        </section>
      ))}
      <button type="button" className="btn" onClick={() => ref.current?.close()}>Cancel</button>
    </dialog>
  );
}
