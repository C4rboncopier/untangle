# Decisions

Newest last. Each entry says what was chosen, why, and what it replaces in the plan if anything.

## Made with the owner, 2026-12-25

- Cables lie on a table, seen from above. No gravity.
- Patch bay look: matte neutral surfaces, colour only in cables.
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
