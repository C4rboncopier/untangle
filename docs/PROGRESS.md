# Progress

To continue: read this file, then `docs/DECISIONS.md`. The full plan is `docs/PLAN.md`.

| Phase                     | State                                                                   |
| ------------------------- | ----------------------------------------------------------------------- |
| 1. Cable prototype        | Done. Waiting for the owner's own feel test.                            |
| 2. Workspace              | Done                                                                    |
| 3. Connections            | Done                                                                    |
| 4. Clips, bundles, groups | Done. Node collision left out (optional in the plan).                   |
| 5. Saving and Untangle    | Done, including image export, thumbnails and the overview               |
| 6. Refinement             | Next: sound, examples, outline, contrast, themes, content policy, audit |
| 7. Hardening              | Not started                                                             |

## Try it

`pnpm dev`, then open http://localhost:5173. The Phase 1 page with its tuning panel is at
http://localhost:5173/prototype.html. If you prefer other values, put them in `src/cables/tuning.ts`.

## Checks

`pnpm test` (unit and physics), `pnpm test:e2e` (browser), `pnpm bench` (run alone), `pnpm lint`,
`pnpm typecheck`.
