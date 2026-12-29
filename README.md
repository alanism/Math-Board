# Math Board

Put a real problem into math you can see and check.

**Local-first, desktop and iPad first.** Math Board runs on your own machine: your problems stay in this browser's storage, the math runs on the device, and the only network calls are the tutor and voice, straight to the companies whose keys you add (or to a model on your own computer). It's designed for a desktop or laptop screen and for iPad (landscape or portrait, touch and Apple Pencil). It still works on a phone, but a phone isn't what it's designed for.

Math Board is for any adult with a problem from home, family or work: scaling a recipe, painting a room, checking a percentage in a draft, pricing an order. It replaces the calculator and the spreadsheet with four paper cards. There are 16 starter problems under Home, Money, Work and Family, all covered by the tutor evals:

1. **The issue (Domain):** the problem in your own words.
2. **What we know, what we want (Concept):** knowns with units, the unknown, and whether the problem takes one step or several.
3. **The picture (Representation):** a drawing made from the engine's numbers. Lengths are line segments, areas are rectangles, a ratio is two bars that grow by the same factor.
4. **Working it out (Reasoning):** the worked solution in plain sentences, with the symbols available on request. **Get a hint** gives one step and one question at a time; **Check my numbers** shows everything.

The teaching lineage is Paul Lockhart and the Greeks (Euclid, Pythagoras, Plato): practical, picture-first reasoning, with symbols last.

Every number comes from `ucc-math`, an exact Python engine (`fractions.Fraction`, no floats) that runs in the browser through Pyodide. It works offline after the first visit, and nothing leaves the device.

## Use it: the Math Board launcher

The launcher is one program that runs Math Board from your computer, for that computer and for an iPad on the same Wi-Fi. People who use it need nothing else installed.

- **Windows (10 or later):** double-click `Math Board.exe`. The first time, Windows may say it protected your PC: choose **More info**, then **Run anyway**. If it asks about networks, allow private networks, so an iPad on your Wi-Fi can open it. Close the window to stop.
- **Mac:** double-click `Math Board.command`. The first time, macOS may say it can't check the app: right-click it, choose **Open**, then **Open** again. Close the window to stop.
- **Omarchy / Linux:** run `./install-linux.sh` once, then start **Math Board** from the app launcher.
- It opens `http://localhost:4747/` in your browser; press **Install** in Math Board to keep it as an app. A second start just opens the browser.
- **iPad:** with the launcher running, choose **More → Use on iPad** and scan the code with the iPad camera. A one-time setup (download a profile, install it, trust it, Add to Home Screen), then Math Board runs on the iPad by itself, offline, even with the computer off. Each device keeps its own problems; Export and Import move them across.

How it works:

| Address | Who | What |
|---|---|---|
| `http://localhost:4747/` | this computer | Math Board (localhost is already a secure address for the browser) |
| `http://<computer>.local:4747/` | the Wi-Fi | only the iPad setup page and profile, never the app |
| `https://<computer>.local:4748/` | the iPad | Math Board, once the iPad trusts this computer |

- The ports never change: an iPad keeps its problems under the exact address it installed from.
- On first start the launcher creates a certificate authority for this computer (`~/Library/Application Support/Math Board` on a Mac, `~/.local/share/math-board` on Linux, `%APPDATA%\Math Board` on Windows; the key is readable by you only). It is **name-constrained**: it can only vouch for `.local` names, `localhost` and private home-network addresses, so even a leaked key could not impersonate a real website to the iPad. A fresh server certificate (397 days, Apple's limit) is made at every start, so a new Wi-Fi address is always covered.
- Build it with `npm run launcher` (this computer's platform) or `npm run launcher:all` (Windows x64, macOS Apple silicon and Intel, Linux x64 and arm64); output in `release/`. It needs [Deno](https://deno.com) 2.9 to build, nothing to run. Each binary is about 125 MB: Deno's runtime plus the 17 MB app with its Python engine.
- `npm run launcher:dev` runs it from source; `npm run test:launcher` tests the certificates, the iPad profile and page, and what each address serves.

## Plain math without a key

Type a problem in **New problem**. When all of it is plain math, the board sets it up by itself: `25% off $60`, `3x + 5 = 20`, `5 miles in km`, `300 g for 4 people, how much for 6?`, `area of a circle, radius 5 cm`. It covers sums, percents, tips and discounts, scaling, sharing, unit conversion, rounding, roots, averages, equations, inequalities, simple shapes and slopes.

It reads fixed forms and never guesses: a story, or anything it only half understands, is left for you or the companion. The forms are in `apps/web/src/model/typed.ts`.

## Work on what a UCC assessment missed

Math Board reads the results file of any UCC math assessment.

1. Take the test and export the results (JSON or text).
2. In Math Board, choose **Test results** and bring the file in. The missed questions are listed with their grade, their standard and what was answered.
3. Choose one. It opens on the board with the question's own picture, drawn again from the data in the file.

- When the question or its picture says exactly what to work out, the plan is set up without a key, but only if the engine gets the test's answer. Otherwise work it out your way, or ask the companion to set it up.
- **Check my numbers** shows the test's answer. The companion is told what was answered, so it can look for the slip, and doesn't get the right answer until you check.
- Afterwards it links back to the test for a fresh question on the same standard, because this was practice. The link carries only the standard and the grade.
- It only reads. The file stays on this device, the learner's name and id are left out, and nothing done here changes a score.

## Use it from Claude Code, Codex, Hermes and other coding tools

The engine is also a command, `ucc-math`, and an MCP server. A coding tool can work a problem out exactly instead of guessing at the arithmetic, and put it on your board with a link. It needs no key and no account, and it runs on your computer.

1. Install the command once (it needs [uv](https://docs.astral.sh/uv/)):

   ```sh
   uv tool install "git+https://github.com/alanism/Math-Board#subdirectory=packages/ucc-math"
   ```

   From a copy of this repository: `uv tool install ./packages/ucc-math`. To update later: `uv tool upgrade ucc-math`.

2. Tell your tool about it:

   | Tool | How |
   |---|---|
   | Claude Code | `claude mcp add --scope user math-board -- ucc-math mcp` |
   | Codex | `codex mcp add math-board -- ucc-math mcp` |
   | Hermes | `hermes mcp add math-board --command ucc-math --args mcp` |
   | Any other MCP client | command `ucc-math`, argument `mcp`, over standard input and output |

3. Start Math Board, then ask: "Work out how many cans of paint I need and put it on Math Board."

| MCP tool | What it does |
|---|---|
| `calculate` | Works out one or more steps and explains each in words and symbols. |
| `list_operations` | Says how to call each operation. |
| `make_board` | Checks a problem, then gives a link that opens it on the board, or opens it in your browser when you ask. |

Without MCP, any tool that can run a command can use it:

```sh
ucc-math calc "3/4 + 2/3"            # an exercise as written
ucc-math run plan.json               # several steps; --json prints the engine's whole response
ucc-math board plan.json --open      # put it on the board; --save board.json makes a file for Import
ucc-math ops                         # every operation, with its inputs
ucc-math run --help                  # what a plan looks like
```

- **The link stays on your computer.** The problem is in the part after `#`, which a browser never sends. A link always adds a new problem, and never changes or replaces one.
- A link opens `http://localhost:4747/`, where the launcher serves Math Board. For a copy served elsewhere, set `MATH_BOARD_URL`.

## Develop


```sh
npm install
npm run dev        # builds the Python wheel, stages Pyodide, starts Vite
npm test           # pytest + Pyodide parity + typecheck + vitest
npm run build      # static files in apps/web/dist, no server needed
```

You also need [uv](https://docs.astral.sh/uv/) for the Python package.

**Before a merge:** `npm run check` runs `npm test`, the launcher tests (if Deno is installed), a production build, and a check that the built page carries the Content Security Policy. It all runs on your own machine; there are no GitHub Actions.

## Tutor evals

Open `evals.html` on the same address as the app (for example `http://localhost:4173/evals.html`). It uses the keys saved in Math Board.

- **Typed:** 74 cases across scaling, percent change (including decreases), area with whole boxes, money per one, margins with packs, multi-step paint, walkways, sharing, hints, framing from the user's words alone, ambiguous starting points, the 8 newest starters as written (the older ones appear with varied numbers), and 4 red-team cases (orders hidden in the issue text or a label, "just ballpark it", "skip the hint"), and 6 context-first cases: two graded worksheets drawn as photos and read live, three problems set up from a description (graded by having the engine calculate the board the companion built), and "make it real". Run one group with `evals.html?cases=homework,start,real`. A **Re-run failed cases** button retries only the failures, for example after a network blip.
- **Voice:** 8 answer-type questions typed into live calls; the tutor answers out loud.
- **Grading is by fixed rules, not by another model.** The engine's number must be stated (digits or words, "seven dollars and fifty cents" included). No uncalculated number may appear. Hints must not give the answer. Frames must check out in the engine. An ambiguous starting point must be asked about.
- **Records:** each run records the model, the companion, the prompt version (a hash of the instructions) and the engine version, and can be downloaded as JSON. `src/evals/evals.test.ts` checks that every case's story matches its board, every board calculates, and every grader catches its failure.

## Install and security

- **Install** in the top bar opens one short note for parents, then the browser's own install prompt (Chrome, Edge, ChromeOS). Where there's no prompt, the note says where to find install: Safari's Add to Dock or Add to Home Screen. Firefox can't install web apps, but the app works fully in a tab. No administrator password is needed. Nothing inside the app repeats the note.
- **Updates:** a new version waits until you press **Update ready · reload**.
- **Content Security Policy:** the built page allows scripts and styles only from itself, and network calls only to itself, the five tutor companies above, `*.elevenlabs.io`, and ports 11434 and 1234 on this computer (Ollama and LM Studio). No inline or eval code. Pyodide runs in a worker. The policy is `CSP` in `apps/web/vite.config.ts`, and `src/csp.test.ts` keeps it strict.
- `public/_headers` adds `frame-ancestors 'none'`, `nosniff`, `no-referrer` and a microphone-only-here Permissions-Policy, for any static server that reads it. Run locally, the `<meta>` policy above is what applies.
- **Red team:** see [docs/red-team.md](docs/red-team.md) for what was attacked, what was fixed and what is accepted. `src/tutor/redteam.test.ts` keeps each attack from working again.
- **Testing the built app against local stand-ins:** build with `MB_ALLOW_LOCAL_APIS=1 npm run build`, which adds `localhost` to `connect-src`.

## Layout

| Path | What |
|---|---|
| `packages/ucc-math` | The exact math engine: units, a fixed set of operations, and the JSON contract (`engine.py`). |
| `packages/ucc-math/src/ucc_math/cli.py`, `mcp.py`, `plans.py` | The `ucc-math` command, the MCP server, and the plans and board links they share. |
| `packages/ucc-math/tests/fixtures/golden.json` | Golden problems, checked under both CPython and Pyodide. |
| `packages/ucc-math/tests/fixtures/assessment_types.json` | One made-up example for each kind of UCC math assessment question a calculation can answer. |
| `apps/web` | Vite + React 19 + Tailwind v4 app, installable as a PWA. |
| `apps/web/src/model/results.ts` | Reading an assessment results file, and comparing answers with the test's. |
| `apps/web/src/model/setup.ts`, `setupPicture.ts`, `setupWords.ts` | Setting a missed question up without a companion, from its figure, its picture or its words. |
| `apps/web/src/model/link.ts` | Reading a problem that arrives in a link. |
| `apps/web/src/ui/TestPicture.tsx` | The assessment questions' pictures, drawn from the data in the results file. |
| `apps/web/src/engine` | The Pyodide worker and its client (4 KB request cap, 10 s timeout, restart on failure). |
| `apps/web/src/model` | The problem model, revisions (stale results are never shown as verified), and IndexedDB storage. |
| `apps/web/src/tutor/providers.ts` | Who can be the typed tutor. `chat.ts`, `claude.ts` and `openai.ts` speak to them. |
| `apps/web/src/ui` | The four cards and the pictures. |
| `apps/web/src/styles/looseleaf` | Vendored [looseleaf](https://github.com/kevintngo/looseleaf) tokens and Kevin Sans (MIT, see its LICENSE). |
| `scripts/build-py.mjs` | Builds the wheel and copies it, with a pinned self-hosted Pyodide, into `apps/web/public`. |
| `apps/launcher` | The Math Board launcher (Deno): the name-constrained certificate authority (`certs.ts`), the iPad page and profile (`setup.ts`), the server (`main.ts`), and the Mac and Linux start files (`start/`). |
| `scripts/build-launcher.mjs` | Compiles the launcher, with the built app inside, into `release/`. |

## Keys and the tutor

Math Board uses your own keys. Open **Keys**, choose who the typed tutor is, paste that company's key, press **Test**, then **Save**. Voice needs an ElevenLabs key as well. Keys are kept on this device in IndexedDB, and each is sent only to its own company, straight from the browser. Exported boards never contain them. A key stays saved when you choose another tutor.

| Tutor | Casual | Thinking |
|---|---|---|
| Meta (the default) | `muse-spark-1.3-contributor` | `muse-wonder-1.0` |
| Claude | `claude-opus-5-6` | the same, at high effort |
| OpenAI | `gpt-6.2-sol` | `gpt-6.3-astra` |
| Google Gemini | `gemini-3.8-flash` | `gemini-4-argon` |
| OpenRouter | `openrouter/auto` | `openrouter/auto`, at high effort |
| On this computer | the model you choose | the same, unless you choose another |

- Change the models under **Keys → Advanced**. **Test** checks the key and lists the models it can use; it costs nothing.
- **On this computer** needs no key and no internet: install [Ollama](https://ollama.com) or [LM Studio](https://lmstudio.ai), choose a model that can use tools, and give it at least 16,000 tokens of context. To read photos, it must also take images. For LM Studio, set the address under **Advanced** to `http://localhost:1234/v1` and allow cross-origin requests (CORS) in its server settings. It works in the browser on that computer, not on an iPad.
- Claude Opus 5.6 needs an Anthropic account that keeps data for 30 days. If a safety check stops a Claude request, Anthropic may have another Claude model answer it.
- The tutor's rules, the number guard and the engine are the same for all of them. The tutor evals below have only been run on Meta's models.

With a tutor set up, the Reasoning card adds **Ask the tutor**:

- **Help me frame this:** the tutor proposes knowns, the unknown and the steps through a `propose_frame` tool. Anything the issue doesn't give is shown as an open unknown. The engine checks the frame before you accept it.
- **Hint in words** and **Explain the check:** the tutor's teaching follows Lockhart, with plain words first.
- **Ask:** a free question about this problem.

The tutor must use the `calculate` tool, which runs the local Python engine, for every number. The **number guard** hides (▢) any number in a reply that you didn't give and the engine didn't calculate. In hint mode it also hides the final answer. You choose what to share (issue, knowns and plan, drawing); other problems are never sent. **Keep as note** saves a reply to the board, and Ctrl+Z undoes it.

### Companions, modes and drawing

- **Companions.** Pick Phaedra, Clio, Soteria or Calypso by clicking the round avatar in the top bar. The avatar shows when the companion is ready, working or listening. Each companion has its own manner and its own ElevenLabs voice: Jessica, Lauren, Hope and Siren. The art is the UCC-ai-mascots v1.0.0 release, bundled under `apps/web/public/mascots` with checksums.
- **Casual / Thinking.** Casual is for quick answers, with `eleven_realtime_v1_mini` for voice. Thinking is for harder math and better drawings, with `eleven_realtime_v1_max` for voice; it is slower and costs more. The typed models are in the table above.
- **The tutor sees the board.** When you share the drawing, or press **Draw it for me**, the tutor gets a PNG snapshot (your drawing with a coordinate grid, beside the engine's picture) and the board as JSON. It can draw lines, rectangles and compass circles, add labels tied to your knowns or to "?", and move or erase marks with `draw_on_board`. Its marks are green, capped at 24 actions per turn, and land as one change that Ctrl+Z removes.

### Talk, show, and let the companion build the board

- **New problem starts with what's going on**, not a template: say it (**Talk it through**), type it, or show it with photos and files (camera or library on iPad, paste or drop on a desktop). The common shapes are one link away.
- **Photos and files** live on the problem: up to 12 photos or PDF pages (shrunk to 1600 px, PDF pages drawn with pdf.js, all on the device) and text or CSV files. The companion reads each photo once into **What Phaedra read**, which you can open and correct; the tutor and the voice work from those notes, so a misread number gets fixed before it's used.
- **The goal behind the goal.** The companion names what the number is for ("really: one trip to the store"), builds the board with **edit_board** (title, unknown, knowns, steps), lets the engine check it, and answers. A number you didn't give is marked **assumed · change it if you know better**; typing over it makes it yours. Each turn's changes are listed and undone together with Ctrl+Z; in a voice call each change is its own undo, and an empty issue card gets what you said, in your words.
- **Homework.** From a photo of a worksheet or a graded quiz or test: what the child got right first, then for each item marked wrong, what it asks, the likely mix-up (said kindly), the engine's answer, a sentence to say to the child, and a real-life version; the first wrong item lands on the board to work together. **Make it real** turns any exercise into an everyday situation with the same numbers. It assumes the adult doesn't remember this math.
- **The engine does homework too.** `arithmetic` works exact expressions the way school teaches them (common denominators, tops times tops, flip and multiply, order of operations, mixed numbers) and `solve_linear` solves one-unknown equations by keeping the scales balanced, ending with a check. Numbers inside expressions are grounded like any other: a made-up one doesn't count as checked.
- **Topics on the UCC math assessments.** The engine also covers exact roots and fractional powers; comparing, rounding, estimating, factors and repeating decimals; simplifying, factoring, completing the square, quadratics, inequalities and pairs of equations; triangles, circles, solids, slope and moves on a grid; and mean, median, spread, chance and ratio shares. Each one explains itself in words and draws its own picture. It also covers the kinds of question that turn up mostly on tests: reading a clock, a beaker, a protractor, a number line, a dot plot, a box plot or a two-way table; regrouping, sequences, growth, scale factors and angles that go together; working backwards to a height, a radius or a price before a discount; and finding the first wrong line in someone's working. Questions about wording or judgement ("which study is an experiment?") have nothing to calculate: the companion can talk them through, but the engine doesn't check them.
- **Practice after a test.** Under **Test results**, bring in the file a UCC assessment exports. A missed question opens with its picture, and when its words or picture say what to work out, the board sets it up without a key. The plan is used only when the engine gets the test's own answer. Practice never changes a score: once a question is worked through, the board links back to that test for a fresh one on the same standard.

### Desk and motion

- **Desk.** Under **Desk** in the top bar: the green **cutting mat** the UCC math notebooks lie on (the default), **blueprint** paper, white paper with a **blue grid**, strand **bamboo** (after IKEA's ANFALLARE top), polished **concrete**, or **gloss white** lacquer. The mat and the papers are CSS grids. Bamboo and concrete are small tileable SVGs drawn by the browser (`apps/web/src/styles/desk/`, inlined into the CSS); gloss white is CSS gradients, with window reflections that stay put while the papers scroll and stronger paper shadows. The choice is saved with your settings and painted before the app loads, so it never flashes.
- **Following the picture.** A plan with several steps shows every step's picture in order, on one page. Only the next step is drawn; what it comes to waits until you ask, and later steps don't show it either. A number carried from an earlier step wears that step's colour. Each opened step says how to check it another way (the engine's `check`, worked backwards from the result and left out when rounding would stop it adding up), so work set up by someone else, or by an AI, can be checked by eye.
- **Setting up by hand.** *Add a number* and *Add a step* on the Concept card build a plan without the companion. They use the same rules as its edits.
- **Answers in words.** "36 cents short", "I need 5 bags" and "no" are read against the engine's answer. An answer in another unit, or one that can't be read, is never called wrong.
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

In **Keys → Advanced**, choose Meta and set the Meta address to `http://localhost:8787/v1`, then use the key `test-key`. For voice, run `npm run mock:eleven` (port 8788), set the ElevenLabs address to `http://localhost:8788`, and use the key `test-key`.
