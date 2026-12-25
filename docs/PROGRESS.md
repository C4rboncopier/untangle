# Progress

To continue: read this file, then `docs/DECISIONS.md`. The full plan is `docs/PLAN.md`.

| Phase              | State                                        |
| ------------------ | -------------------------------------------- |
| 1. Cable prototype | Done. Waiting for the owner's own feel test. |
| 2. Workspace       | Next                                         |

## Try it

`pnpm dev`, then open http://localhost:5173/prototype.html. Drag cables, plugs and nodes. The panel
changes the feel live. If you prefer other values, put them in `src/cables/tuning.ts`.

## Checks

`pnpm test` (unit and physics), `pnpm test:e2e` (browser), `pnpm bench` (run alone), `pnpm lint`,
`pnpm typecheck`.
