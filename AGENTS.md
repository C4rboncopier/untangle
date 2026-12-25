# Working on Untangle

For anyone changing the code, people and coding agents alike. Read `docs/PROGRESS.md` first, then
`docs/ARCHITECTURE.md`. `docs/DECISIONS.md` says why things are the way they are.

## Commands

| Command                                             | Checks                                                      | About |
| --------------------------------------------------- | ----------------------------------------------------------- | ----- |
| `pnpm test`                                         | Physics, document, layout, files, colors                    | 1 s   |
| `pnpm typecheck`                                    | Types                                                       | 1 s   |
| `pnpm lint`                                         | Style and import rules. `pnpm format` fixes it.             | 1 s   |
| `pnpm test:e2e`                                     | The app in Chromium                                         | 20 s  |
| `pnpm test:build`                                   | The finished app under its content policy                   | 5 s   |
| `pnpm test:browsers`                                | The app in Firefox and WebKit                               | 1 min |
| `pnpm bench`, `pnpm bench:app`, `pnpm bench:memory` | Speed and memory. One at a time, with nothing else running. | 1 min |

The first five can run side by side.

## Rules that keep it working

1. Only `DocumentStore` changes the document, through `transact` or `begin`, `preview` and `commit`.
   One gesture is one undo step.
2. The simulation writes a cable's resting `path` and nothing else.
3. `src/cables/` and `src/document/` don't import Pixi, React or Zustand. Lint enforces it.
4. React never draws the canvas. Pixi never decides what is allowed.
5. Nothing runs while nothing moves. A new animation asks the `FrameLoop` for frames and stops.
6. The finished app loads only its own files and runs no code made from text. A new package has to work
   under that content policy; `pnpm test:build` shows whether it does.
7. A change to the file format raises `SCHEMA` and adds a step to `migrate`. See `docs/SCHEMA.md`.

## Habits

- Write the test first and see it fail. Physics and document changes get unit tests, anything a person
  does gets a browser test. `tests/table.ts` finds nodes, ports and cables on the canvas by name.
- How a cable feels is set in `src/cables/tuning.ts`. Try values at
  http://localhost:5173/prototype.html, which has sliders for them.
- Look at the result in both themes. Tests can't tell whether something looks right.
- American spelling. Wording rules are in `DESIGN.md`.
- `pnpm` reports that pixi.js wants to run an install script. It adds agent instructions the app doesn't
  need, so leave it unapproved.

## Easy to get wrong

- `import 'pixi.js/unsafe-eval'` has to stay first in `main.tsx`. Despite its name, it is what lets Pixi
  run without `eval`.
- Pixi's shared clock is switched off and advanced after each drawing. Without that it wakes the page 60
  times a second or more while idle.
- Don't give Pixi a `CanvasSource` for a picture painted at a free scale. Rounding can make it resize the
  canvas, which erases it. `Drawn` in `src/render/drawn.ts` shows the way that works.
- The tests run at 100% screen scaling. Check drawing changes at 150% too, with `deviceScaleFactor`.
- Test output belongs in `test-results/`. The dev server watches other folders and reloads the page when
  a report changes there.
