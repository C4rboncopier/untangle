# Progress

To continue: read this file, then `docs/DECISIONS.md`. The full plan is `docs/PLAN.md`.

| Phase                     | State                                                           |
| ------------------------- | --------------------------------------------------------------- |
| 1. Cable prototype        | Done. The owner approved the feel on 2026-12-25.                |
| 2. Workspace              | Done                                                            |
| 3. Connections            | Done                                                            |
| 4. Clips, bundles, groups | Done. Node collision left out (optional in the plan).           |
| 5. Saving and Untangle    | Done, including image export, thumbnails and the overview       |
| 6. Refinement             | Done. Sounds were only measured, so they still need a listener. |
| 7. Hardening              | Done. All targets met. Chromium, Firefox and WebKit pass.       |
| 8. Small trial            | Next, and it needs people: see below                            |

## Try it

`pnpm dev`, then open http://localhost:5173. The Phase 1 page with its tuning panel is at
http://localhost:5173/prototype.html. If you prefer other values, put them in `src/cables/tuning.ts`.

## Checks

The commands are in `AGENTS.md`.

## Waiting for the owner

1. **Sounds.** They were measured for length and loudness and never heard.
2. **License and name**, before publishing. "Untangle" is also the name of a kind of puzzle.
3. **The trial:** three to five people do a real task here and in the tool they normally use. The guide
   is `docs/TRIAL.md`.

## Known flaws

- **A plug dropped on a node, or on a port that refuses it, disconnects its cable.** It should return to
  its port, as `docs/DECISIONS.md` says. In `unplug` in `src/interaction/pointer.ts`, `target` finds the
  held plug itself under the pointer. People meet this when they drag a second cable from a port in use
  and press the plug. `Ctrl+Z` brings the cable back.
- A cable pulled into a wide curve long ago keeps that curve after its node moves. `R` straightens it.
- Cables look slightly wavy while a node is being carried, and calm down when it stops.
- An unplugged cable in the hand has a small hook near its plug.
- WebKit was tested with Playwright's build on Windows, not with Safari on a Mac.

## Not built

A minimap, and cables that bend around nodes on their own. Both were optional. Phase 9 in the plan lists
later ideas: a desktop app, imports from npm and Docker Compose, more templates.
