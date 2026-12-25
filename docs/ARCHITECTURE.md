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

## State

| State                          | Where                                            | Saved      | Undoable |
| ------------------------------ | ------------------------------------------------ | ---------- | -------- |
| Document                       | `DocumentStore`                                  | yes        | yes      |
| Selection, hover, open panels  | Zustand `ui` store                               | no         | no       |
| Particles                      | `CableWorld`                                     | no         | no       |
| Viewport                       | `Viewport`, copied into the document when saving | yes        | no       |
| Theme, sound, motion, snapping | `settings/`                                      | per device | no       |
