# Architecture

```text
pointer, keyboard ─▶ interaction ─▶ document store ─▶ sync ─▶ cable world ─▶ scene (Pixi)
                          │                │                        │
                          └── grab, tow ───┼────────────────────────┘
                                           ├─▶ scene (nodes)
                                           ├─▶ React panels
                                           └─▶ storage
        cable world ── resting path only ─▶ document store (settlePaths)
```

| Folder                                                   | Owns                                              | May import       |
| -------------------------------------------------------- | ------------------------------------------------- | ---------------- |
| `document/`                                              | Types, edits, port rules, history. Pure.          | nothing          |
| `cables/`                                                | Particles and shapes. Pure.                       | nothing          |
| `render/`                                                | Pixi scene, viewport, drawing nodes and cables    | document, cables |
| `interaction/`                                           | Turning input into edits and grabs                | all above        |
| `app/`                                                   | `Workspace`: wires the parts together, sync rules | all above        |
| `ui/`                                                    | React panels, menus, outline                      | app              |
| `storage/`, `layout/`, `audio/`, `settings/`, `presets/` | As named                                          | document         |

## Rules

1. Only `DocumentStore.transact`, or a `begin`/`preview`/`commit` gesture, changes the document.
   One gesture is one history entry.
2. The simulation writes one thing: a cable's resting `path`, through `settlePaths`. It folds into
   the newest history entry and never adds one.
3. Unsettled paths are flushed before a new transaction opens, and before undo.
4. Undo, redo and load place cables on their saved paths at rest. No re-simulation.
5. React never draws the canvas and never sees a particle. Pixi never decides what is valid.

## Drawing

- `FrameLoop` runs only while something changes. Idle means no frames.
- Each node is one canvas-drawn texture (face, icon, text, sockets), redrawn when the node changes
  or zoom crosses a step. This keeps text sharp and means one sprite per node.
- Selection, hover and port highlights are a separate overlay, so they never redraw a node.
- Each cable is one mesh with a shared shader, uploaded only while it moves.

## Saving

`Session` decides what is open and keeps it saved. `Library` is where it is kept: IndexedDB, or
memory where a browser blocks that.

- Saves run 500 ms after the last change, at most 3 s after the first, and when the page is hidden.
  Never in the middle of a drag.
- Each save checks a revision number inside one database transaction. If another tab saved first,
  this tab goes on as a copy, so neither version is lost.
- What was there before is kept as an earlier version, at most every ten minutes, ten per workspace.
- Everything read back, from storage or a file, goes through `readDoc`. See `docs/SCHEMA.md`.

## Untangle

`arrange` turns the document into a graph for ELK, which runs in a worker and is loaded on first
use. The result is shown as an open gesture on the document, so keeping it is `commit` and putting it
back is `cancel`. Locked nodes, and everything outside the selection, stay. The rest is fitted around
them. A cable gets a relaxed curve, or the engine's route if the curve would run behind a node.

## State

| State                          | Where                                            | Saved      | Undoable |
| ------------------------------ | ------------------------------------------------ | ---------- | -------- |
| Document                       | `DocumentStore`                                  | yes        | yes      |
| Selection, hover, open panels  | Zustand `ui` store                               | no         | no       |
| Particles                      | `CableWorld`                                     | no         | no       |
| Viewport                       | `Viewport`, copied into the document when saving | yes        | no       |
| Theme, sound, motion, snapping | `settings/`                                      | per device | no       |
