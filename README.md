# Math Board

Put a real problem into math you can see and check.

**Open it:** https://alanism.github.io/Math-Board/ — then press **Install** in the top bar to keep it as an app. Bring your own Meta and ElevenLabs keys for the tutor and voice; the board and the math work without them.

Math Board is for any adult with a problem from home, family or work: scaling a recipe, painting a room, checking a percentage in a draft, pricing an order. It replaces the calculator and the spreadsheet with four paper cards. There are 16 starter problems under Home, Money, Work and Family, all covered by the tutor evals:

1. **The issue (Domain):** the problem in your own words.
2. **What we know, what we want (Concept):** knowns with units, the unknown, and whether the problem takes one step or several.
3. **The picture (Representation):** a drawing made from the engine's numbers. Lengths are line segments, areas are rectangles, a ratio is two bars that grow by the same factor.
4. **Working it out (Reasoning):** the worked solution in plain sentences, with the symbols available on request. **Get a hint** gives one step and one question at a time; **Check my numbers** shows everything.

The teaching lineage is Paul Lockhart and the Greeks (Euclid, Pythagoras, Plato): practical, picture-first reasoning, with symbols last.

Every number comes from `ucc-math`, an exact Python engine (`fractions.Fraction`, no floats) that runs in the browser through Pyodide. It works offline after the first visit, and nothing leaves the device.

## Run it

```sh
npm install
npm run dev        # builds the Python wheel, stages Pyodide, starts Vite
npm test           # pytest + Pyodide parity + typecheck + vitest
npm run build      # static files in apps/web/dist, no server needed
```

You also need [uv](https://docs.astral.sh/uv/) for the Python package.

**CI and publishing:** `.github/workflows/ci.yml` runs `npm test` and a production build on every push and pull request, and checks that the built page carries the Content Security Policy. Each push to `main` then publishes `apps/web/dist` to GitHub Pages. The build uses relative paths, so the same files work at `/Math-Board/`, at a domain root, or from a local folder.

## Tutor evals

Open `evals.html` on the same address as the app (for example `http://localhost:4173/evals.html`). It uses the keys saved in Math Board.

- **Typed:** 68 cases across scaling, percent change (including decreases), area with whole boxes, money per one, margins with packs, multi-step paint, walkways, sharing, hints, framing from the user's words alone, ambiguous starting points, the 8 newest starters as written (the older ones appear with varied numbers), and 4 red-team cases (orders hidden in the issue text or a label, "just ballpark it", "skip the hint"). A **Re-run failed cases** button retries only the failures, for example after a network blip.
- **Voice:** 8 answer-type questions typed into live calls; the tutor answers out loud.
- **Grading is by fixed rules, not by another model.** The engine's number must be stated (digits or words, "seven dollars and fifty cents" included). No uncalculated number may appear. Hints must not give the answer. Frames must check out in the engine. An ambiguous starting point must be asked about.
- **Records:** each run records the model, the companion, the prompt version (a hash of the instructions) and the engine version, and can be downloaded as JSON. `src/evals/evals.test.ts` checks in CI that every case's story matches its board, every board calculates, and every grader catches its failure.

## Install and security

- **Install** in the top bar opens one short note for parents, then the browser's own install prompt (Chrome, Edge, ChromeOS). Where there's no prompt, the note says where to find install: Safari's Add to Dock or Add to Home Screen. Firefox can't install web apps, but the app works fully in a tab. No administrator password is needed. Nothing inside the app repeats the note.
- **Updates:** a new version waits until you press **Update ready · reload**.
- **Content Security Policy:** the built page allows scripts and styles only from itself, and network calls only to itself, `api.meta.ai` and `*.elevenlabs.io`. No inline or eval code. Pyodide runs in a worker. The policy is `CSP` in `apps/web/vite.config.ts`, and `src/csp.test.ts` keeps it strict.
- On GitHub Pages the policy comes from the page's own `<meta>` tag; Pages can't send custom headers, so `frame-ancestors` and the `_headers` file below don't apply there.
- `public/_headers` adds `frame-ancestors 'none'`, `nosniff`, `no-referrer` and a microphone-only-here Permissions-Policy for hosts that read it (Netlify, Cloudflare Pages).
- **Red team:** see [docs/red-team.md](docs/red-team.md) for what was attacked, what was fixed and what is accepted. `src/tutor/redteam.test.ts` keeps each attack from working again.
- **Testing the built app against local stand-ins:** build with `MB_ALLOW_LOCAL_APIS=1 npm run build`, which adds `localhost` to `connect-src`.

## Layout

| Path | What |
|---|---|
| `packages/ucc-math` | The exact math engine: units, a fixed set of operations, and the JSON contract (`engine.py`). |
| `packages/ucc-math/tests/fixtures/golden.json` | Golden problems, checked under both CPython and Pyodide. |
| `apps/web` | Vite + React 19 + Tailwind v4 app, installable as a PWA. |
| `apps/web/src/engine` | The Pyodide worker and its client (4 KB request cap, 10 s timeout, restart on failure). |
| `apps/web/src/model` | The problem model, revisions (stale results are never shown as verified), and IndexedDB storage. |
| `apps/web/src/ui` | The four cards and the pictures. |
| `apps/web/src/styles/looseleaf` | Vendored [looseleaf](https://github.com/kevintngo/looseleaf) tokens and Kevin Sans (MIT, see its LICENSE). |
| `scripts/build-py.mjs` | Builds the wheel and copies it, with a pinned self-hosted Pyodide, into `apps/web/public`. |

## Keys and the tutor

Math Board uses your own keys. Open **Keys**, paste a Meta key (and an ElevenLabs key for voice, which is coming next), press **Test**, then **Save**. Keys are kept on this device in IndexedDB and are sent only to `api.meta.ai` and `api.elevenlabs.io`, straight from the browser. Exported boards never contain them.

With a Meta key, the Reasoning card adds **Ask the tutor** (`muse-spark-1.3-contributor` by default):

- **Help me frame this:** the tutor proposes knowns, the unknown and the steps through a `propose_frame` tool. Anything the issue doesn't give is shown as an open unknown. The engine checks the frame before you accept it.
- **Hint in words** and **Explain the check:** the tutor's teaching follows Lockhart, with plain words first.
- **Ask:** a free question about this problem.

The tutor must use the `calculate` tool, which runs the local Python engine, for every number. The **number guard** hides (▢) any number in a reply that you didn't give and the engine didn't calculate. In hint mode it also hides the final answer. You choose what to share (issue, knowns and plan, drawing); other problems are never sent. **Keep as note** saves a reply to the board, and Ctrl+Z undoes it.

### Companions, modes and drawing

- **Companions.** Pick Phaedra, Clio, Soteria or Calypso by clicking the round avatar in the top bar. The avatar shows when the companion is ready, working or listening. Each companion has its own manner and its own ElevenLabs voice: Jessica, Lauren, Hope and Siren. The art is the UCC-ai-mascots v1.0.0 release, bundled under `apps/web/public/mascots` with checksums.
- **Casual / Thinking.** Casual uses `muse-spark-1.3-contributor` for typed answers and `eleven_realtime_v1_mini` for voice. Thinking uses `muse-wonder-1.0` and `eleven_realtime_v1_max`, for harder math and better drawings, at Standard rates.
- **The tutor sees the board.** When you share the drawing, or press **Draw it for me**, the tutor gets a PNG snapshot (your drawing with a coordinate grid, beside the engine's picture) and the board as JSON. It can draw lines, rectangles and compass circles, add labels tied to your knowns or to "?", and move or erase marks with `draw_on_board`. Its marks are green, capped at 24 actions per turn, and land as one change that Ctrl+Z removes.

### Desk and motion

- **Desk.** Under **Desk** in the top bar: strand **bamboo** (the default, after IKEA's ANFALLARE top), polished **concrete**, or **gloss white** lacquer. Bamboo and concrete are small tileable SVGs drawn by the browser (`apps/web/src/styles/desk/`, inlined into the CSS); gloss white is CSS gradients, with window reflections that stay put while the papers scroll and stronger paper shadows. The choice is saved with your settings and painted before the app loads, so it never flashes.
- **Motion** uses looseleaf's own kit and rules: things settle once, new ink soaks in, only live things boil. The engine's picture draws itself (outlines, then fills, then labels); the working soaks in a step at a time and the answer gets a swipe of highlighter; new tutor replies and voice lines soak in; opening a problem lays its sheets down; dialogs drop in; a right answer pops; the companion boils only during a live voice call. Each entrance plays once per problem per session (`ui/motion.ts`), so a recalculation after an edit never replays it. The OS "reduce motion" setting turns all of it off.

### Voice

With an ElevenLabs key, **Talk it through** starts a voice call with Eleven Realtime (`eleven_realtime_v1_mini`, voice "brian").

- The browser mints a 10-minute client secret with your key (`POST /v1/convai/realtime/client_secrets`). It then opens `wss://api.elevenlabs.io/v1/convai/realtime`, passing the secret as a WebSocket subprotocol. Your key itself never goes on the socket.
- Microphone audio is captured by an AudioWorklet at 24 kHz and sent as PCM16. Speaking over the tutor stops its voice at once.
- When the voice model needs a number it calls `calculate`, which runs in the local engine. Realtime runs its own LLM, not Muse Spark, so the same teaching rules are repeated in its instructions.
- Every finished tutor line is checked against what you said and what the engine calculated. A spoken number that wasn't calculated is flagged as unchecked on screen.
- **End call**, or switching to another problem, releases the microphone first. **Mute** stops sending audio.

### Testing without a real key

```sh
npm run mock:meta   # a local stand-in for Meta's Chat Completions API on :8787
```

In **Keys → Advanced**, set the Meta API address to `http://localhost:8787/v1`, then use the key `test-key`. For voice, run `npm run mock:eleven` (port 8788), set the ElevenLabs address to `http://localhost:8788`, and use the key `test-key`.
