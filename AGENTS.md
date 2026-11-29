# Notes for coding agents

- **Build plan:** `~/Documents/math-board_kanban.html`. Each task has a lead hero card. Update the board with the `enochian-build-board` skill: extract it, edit the JSON, then render it again.
- **Gate:** `npm test` must pass. It runs pytest, builds and stages the wheel, typechecks, and runs vitest, which includes running the shipped wheel inside Pyodide.
- **Numbers:** they only come from `ucc-math`. The UI and any model must never do arithmetic for display. Add new math as an operation in `packages/ucc-math/src/ucc_math/operations.py`, with named roles. Every operation explains itself in plain sentences first (`say`) and in symbols second (`math`), and returns the numbers its picture needs.
- **Revisions:** any input change bumps `rev`. A result is applied only when its `rev` matches the current one (`model/plan.ts`). Imports drop results so they are recalculated.
- **Product rules:** bring your own keys. No server, no database, no accounts, no in-app disclaimers or gates. The audience is any adult.
- **Golden fixtures:** add new cases to `packages/ucc-math/tests/fixtures/golden.json`. Both test runners read that file.
