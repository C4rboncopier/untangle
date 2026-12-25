# Decisions

Newest last. Each entry says what was chosen, why, and what it replaces in the plan if anything.

## Made with the owner, 2026-12-25

- Cables lie on a table, seen from above. No gravity.
- Patch bay look: matte neutral surfaces, color only in cables.
- Portfolio or personal tool. Beta and distribution work is reduced.
- Build phases 1 to 7 overnight. The feel gate was judged by tests and recorded drags; the owner
  confirms the feel afterwards.

## Phase 1

- **Variable substeps per frame instead of interpolation.** The plan had a 60 Hz step with
  interpolated drawing, which adds a frame of delay. A fixed 480 Hz substep with a varying count per
  frame gives the same stability without it.
- **Grabbed point is held, not pulled by a soft spring.** Zero delay, and simpler. The plan had a
  soft pull.
- **A carried end eases its cable toward a fresh lay.** Not in the plan. Without it, moving a node
  left its cables crumpled, which failed the feel review. A nudge keeps your shape; a long carry
  tidies it.
- **pixi.js asks to install agent skills through pnpm.** Left unapproved. The app doesn't need it.

## Phases 2 to 4

- **American spelling** in code and interface, to match the names libraries use ("color", "center").
- **Dropping a plug on empty table disconnects it**, and undo plugs it back. Dropped on a node or a
  port that refuses it, the plug returns.
- **Dragging from an occupied port:** the plug itself unplugs, the inner half of the port starts
  another cable.
- **The receiving plug is pointed**, so direction never depends on color.
- **New cables take the least-used color.**
- **Tied cables run dead straight between ties**, with a short lead-in at each side. With spare
  length they bowed into each other.
- **Bundling lays its cables afresh** but keeps their clips.
- **A cable whose two ends both move goes along whole**, with its clips, unless a clip is locked. Fixed
  a drag of 50 nodes that took 33 ms a frame. It now takes 17 ms.
- **Grid snapping is off by default.** Fades and glides are skipped with reduced motion.
- **Node collision is left out.** The plan had it as optional. Cables pass beneath nodes, and Untangle
  routes them around.

## Phase 5

- **The Untangle preview is the real arrangement**, not ghosts beside the old one. You judge the actual
  result, and "Put it back" returns everything. The plan had ghosts.
- **Two tabs on one workspace:** the tab that saves second goes on as a copy. Merging was not worth
  its complexity.
- **Files always open as their own workspace** and never replace one.
- **Saved shapes keep 24 points**, not 16. Strongly curved cables came back up to 2 px off.
- **Files are written without line breaks**, so the largest workspace allowed stays well under the
  10 MB that can be opened. The same limits (2,000 nodes, 5,000 connections) apply while editing.
- **No organization score.** The Overview gives plain facts, as the plan decided.
- **Relaxed curves win over the engine's routes** wherever they stay visible. They look better.

## Phase 6

- **Cable colors were measured, then changed.** Several pairs looked almost the same with some kind
  of color blindness, such as blue and violet. Neighboring colors now differ in lightness too. Tests
  hold the distances and the contrast. The light theme keeps smaller distances than the dark one,
  because larger ones turned yellow into brown and red into maroon.
- **`palette.ts` owns the cable colors.** The interface takes them from there as CSS variables.
- **High contrast reaches the canvas**, not only the panels.
- **Curves get finer when zoomed in**, and node pictures are drawn at exactly their size on screen.
- **The finished app has a strict content policy**, added by the build. No code from text, nothing
  from other sites. Pixi, Zod and Base UI each needed one setting for it.
- **The outline is a panel beside the canvas**, open to everyone, not hidden for screen readers only.
  It lists nodes column by column, the way cables usually run.
- **One accessibility rule has an exception in the tests:** open menus may sit outside the page's
  landmarks. That is a recommendation, not a requirement, and menus always work that way.
- **The font comparison was skipped.** The plan wanted Archivo compared with two others on real
  labels. The others would have needed packages that were not approved. Archivo reads well at every
  size that was checked.

## Phase 7

- **A quick flick keeps the cable where it was let go.** Firefox and WebKit showed the flaw: they deliver
  a fast drag in a few frames, and the cable could end up 200 px away. Release now follows the hand to
  its last position and slows the whole cable, not only the held point. Speed at release is limited to
  300 px/s, down from 400.
- **Pixi's clock is advanced by the app's own frame loop.** On its own it kept the page awake while idle.
- **Node pictures are painted in main memory.** On the graphics card, reading them back caused pauses of
  35 to 75 ms after zooming.
- **Only changed cables are compared after an edit.** Dragging one of 1,000 nodes went from 45 to 15 ms a
  frame on the Intel graphics.
- **One pause is accepted:** the first selection in a very large workspace on the Intel graphics.
- **Ties are light in the dark theme.** They were nearly the color of the table and looked like gaps.
- **A loose cable joins a bundle with the same key that makes one.** Select it with a cable or tie of the
  bundle and press `B`. Before, that pulled the tied cable out of its bundle.
- **No worker for the physics.** The measurements give no reason for one.
- **Accessibility checks wait until a panel has faded in.** WebKit was sometimes measured halfway through
  a fade and reported low contrast that nobody sees. Fully visible panels had no such finding.
- **Pictures go to Pixi as an `ImageSource`.** With a `CanvasSource`, about one size in ten came out blank
  after zooming, because of a rounding error. A picture taken at 150% screen scaling showed it. All the
  tests had run at 100%, at zooms that happened to work.

## After phase 7

- **The owner approved the feel of the cables**, 2026-12-25, with drag 6, friction 2500, stiffness 1000,
  smallest curve 18 px and slack 5%. Changing these in `src/cables/tuning.ts` needs a new feel test.
