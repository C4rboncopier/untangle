# Untangle: development plan

## Context

You want a diagram workspace whose connections behave like real cables: grab them, pull them, clip them, bundle them, and they settle where you leave them. The project folder is empty, so everything here is new. The brief requires a small cable prototype first. You have since asked me to keep building overnight without waiting for your feel test.

**Your decisions**

| Decision | Choice | What it means |
|---|---|---|
| Cable feel | Lies on a table | Seen from above, with friction and no gravity. Cables stay where you leave them. |
| Look | Patch bay | Matte neutral surfaces, machined ports, cables carry the saturated colour. |
| Goal | Portfolio or personal tool | Spend on the core interaction. Beta, distribution and support shrink. |
| Overnight | Keep building | Phases 1 to 7 in order. |

**What approval covers:** `git init`, local commits at each checkpoint, installing the packages in section E, and building **Phases 1 to 7** unattended, under the rules below. Nothing is pushed, published or bought, and nothing outside the project folder is changed, apart from package caches and temporary files.

### Overnight rules

1. **The feel gate stays, judged by checks instead of by you.** Phase 1 must pass its measured targets and my own look at recorded drags. If two tuning rounds fail, I stop there and write up why.
2. **Your verdict still counts.** Friction, slack, damping and bend stay in one file with a tuning panel, so you can change the feel without touching later work.
3. **Every phase ends in a working state:** tests pass, local commit, and `docs/PROGRESS.md` updated with what is done, what is not, and how to continue.
4. **Defaults, not questions.** Choices go to section Q defaults, or the simplest reversible option, and are logged in `docs/DECISIONS.md`.
5. **A blocked step is skipped, not forced.** If something needs a permission I don't have, I record it and do other work that doesn't depend on it.

---

## A. Executive summary

In other diagram tools, a line is drawn *for* you between two boxes. In Untangle, a cable is a thing you handle. Three behaviours make that useful as well as pleasant:

1. **What you arrange stays arranged.** Friction holds a cable's shape, and the shape is saved.
2. **Tug to trace.** Grabbing a cable lights both ends and dims the rest, the way you find a real cable behind a desk.
3. **Tidying is the main activity.** Clips, ties and lanes are direct tools. Automatic layout assists them.

## B. References and differentiation

| Reference | Take | Avoid |
|---|---|---|
| [VCV Rack](https://vcvrack.com/manual/MenuBar) | Adjustable cable tension and opacity; full opacity on port hover | Cables covering the panel. Users ask for ways to [hide overlapping cables](https://community.vcvrack.com/t/is-it-possible-for-a-module-to-hide-diminish-overlapping-cables/21595). |
| [patchbay.js](https://www.npmjs.com/package/patchbay.js) | Closest existing library: physics ropes between DOM elements, with snapping | No document model, routing, bundles or undo listed in its docs |
| [Knode](https://80.lv/articles/every-cable-is-physically-simulated-in-this-cable-untangling-puzzle), Cable Management Simulator | Evidence that handling cables is satisfying in itself | Puzzle goals and game framing |
| Blender, Unreal, Houdini, TouchDesigner node editors | Drag from port, reroute points, type colours, dense keyboard use | Static curves; reroute points that feel like bookkeeping |
| draw.io, Miro, Lucidchart, FigJam | Familiar selection, pan and zoom conventions | Connectors that reroute themselves without being asked |
| Obsidian graph | Hover highlights neighbours | Layout that never holds still |
| Linear, Raycast, Figma | Command palette, compact controls, quiet chrome | Copying their look |

My searches found no diagramming product with this combination. The search was not exhaustive. Rows without links are from general knowledge, not fresh research.

**Bundling can mislead.** Research on edge bundling describes [false adjacencies](https://hal-enac.archives-ouvertes.fr/hal-01354270): merged edges suggest links that don't exist. Untangle's bundles therefore keep every cable visible in its own lane.

## C. Product concepts compared

| Concept | Strength | Weakness | Complexity |
|---|---|---|---|
| Engineering visualization tool | Clear professional use | Needs deep domain features before it is credible | High |
| **Physical graph editor (recommended)** | Domain-neutral; the interaction is the product | Must prove physics helps rather than distracts | Medium |
| Organizational sandbox | Fastest to delight | Little reason to return | Low |

Build the physical graph editor and borrow the sandbox's feel. Templates add domains later without engine changes.

## D. Technology comparison

Scores are my judgement from 1 to 5, weighted.

**Rendering**

| | Speed 25% | Custom drawing 25% | Interaction 15% | Text 10% | Upkeep 15% | Browsers 10% | Total |
|---|---|---|---|---|---|---|---|
| **PixiJS** | 5 | 5 | 4 | 3 | 4 | 5 | **4.50** |
| Canvas 2D | 3 | 4 | 3 | 5 | 4 | 5 | 3.80 |
| Konva | 3 | 3 | 5 | 4 | 4 | 5 | 3.75 |
| Three.js | 5 | 4 | 2 | 2 | 3 | 5 | 3.70 |
| SVG / React Flow | 2 | 2 | 5 | 5 | 4 | 5 | 3.35 |
| Raw WebGL / WebGPU | 5 | 5 | 1 | 1 | 1 | 4 | 3.30 |

**Physics**

| | Stability 30% | Control of feel 25% | Speed 15% | Shape 10% | Simplicity 20% | Total |
|---|---|---|---|---|---|---|
| **Custom XPBD with substeps** | 5 | 5 | 5 | 5 | 4 | **4.80** |
| Verlet with relaxation | 3 | 4 | 5 | 4 | 5 | 4.05 |
| Rapier 2D | 4 | 2 | 3 | 3 | 2 | 2.85 |
| Spring-mass | 1 | 3 | 4 | 3 | 4 | 2.75 |
| Planck | 3 | 2 | 2 | 3 | 3 | 2.60 |
| Matter.js (last release June 2024) | 2 | 2 | 2 | 3 | 3 | 2.30 |

Rigid-body engines spend effort on contacts and rotation that cables don't need, and hide the friction and settling controls we need most.

**Everything else**

| Area | Choice | Rejected, and why |
|---|---|---|
| UI state | Zustand | Redux Toolkit: more ceremony. Jotai: suits many small atoms, not one document. |
| Undo | Immutable document references | Commands: an inverse for every action. Patches: unnecessary when unchanged parts are shared. |
| Storage | IndexedDB through `idb` | Dexie: query features we won't use. OPFS: suits large files. SQLite: desktop only. |
| Animation | CSS for panels, a small spring helper on canvas | Motion, GSAP: a dependency for about ten transitions |
| Layout | ELK in a worker | Dagre: weaker port support. D3-force: no direction, never quite still. |
| Desktop, later | Tauri | Electron: far larger downloads. [Tauri's web engine varies by system](https://betterstack.com/community/guides/scaling-nodejs/tauri-vs-electron-vs-deno-vs-electrobun/), so WebGL needs testing on each. |

## E. Recommended stack

Versions are from npm on 2026-12-25.

| Package | Purpose | Phase |
|---|---|---|
| TypeScript 7.1, Vite 8.4 | Language and build | 1 |
| pixi.js 8.24 (WebGL first) | Canvas; [meshes with directly editable buffers](https://pixijs.com/8.x/guides/components/scene-objects/mesh) | 1 |
| Vitest 5.1, fast-check 5, Playwright 1.66 | Unit, property and browser tests | 1 |
| Biome 2.6 | Lint and format in one tool | 1 |
| React 19.3, Zustand 5.1, Immer 11 | Interface, state, document edits | 2 |
| @base-ui/react 1.10 | Accessible menus, dialogs, popovers | 2 |
| zod 4.6, idb 8 | Import validation, storage | 5 |
| elkjs 0.12 (EPL-2.0 or GPL-3.0+) | Automatic layout, loaded on demand | 5 |
| @axe-core/playwright 4.14 | Accessibility checks | 6 |

React never renders the canvas and never sees a particle.

## F. Physics design

### What I measured

An in-memory solver test in Node, 20 particles per cable. The free end swings at up to 900 and 2,700 px/s.

| 100 cables | Median per frame | Worst stretch, normal drag | Worst stretch, violent drag | Came to rest |
|---|---|---|---|---|
| 1 step, 16 iterations | 0.50 ms | 23% | 90% | 1.5 to 1.9 s |
| 8 substeps, 1 iteration | 0.30 ms | 26% | 127% | Not within 7 s |
| **8 substeps, 2 iterations** | 0.55 ms | 12% | 25% | 1.9 to 2.3 s |
| 16 substeps, 1 iteration | 0.60 ms | 9% | 44% | 2.0 to 2.4 s |

- **Speed is not the constraint.** 1,000 cables at 8 substeps and 1 iteration took 2.9 ms. No physics worker for the MVP.
- **Settling is.** These runs used gravity. The three table-friction runs, with friction applied *before* the solver, never came to rest. The design below applies it after.
- **Stretch is still too high** everywhere, so the design adds a reach limit.

[Published results](https://diglib.eg.org/handle/10.1145/3309486-3340247) also favour substeps over iterations.

### Model

- **Particles:** flat `Float64Array`s for x, y, previous x, previous y and inverse mass. 10 to 24 per cable, by length.
- **Time:** fixed 1/60 s step, 8 substeps, 2 iterations. Rendering interpolates. At most 3 steps per frame, then drop time, so a stall can't cause an explosion.

```text
for each substep (h = 1/480 s):
  move ends to their ports, or to the pointer (interpolated)
  predict:   x += (x - prev) * exp(-drag * h)
  repeat 2x:
    distance    dx = -(d - rest) / (w1 + w2 + compliance / h^2)
    bend        push i-1 and i+1 apart when the curve is tighter than minRadius
    grab        soft pull on the two particles around the grabbed point
    clips/ties  hold the nearest particle at the clip
  reach limit:  particle i stays within i * rest of each fixed end
  friction (after solving):
    v = (x - prev) / h
    if |v| < staticSpeed: x = prev            // truly stops
    else: reduce |v| by friction * h
```

| Concern | Design |
|---|---|
| Stretching | The reach limit is one cheap pass. Target: under 5% in normal dragging. |
| Pulled too far | Cable pays out length, so it never tethers a node or drags one along. |
| Too much slack | Length retracts toward its preferred slack only while an end is moving. |
| Default shape | Without gravity there is no natural one. A "lay path" leaves each port straight, then curves. Reset returns to it. |
| Port exit | The first segment follows the port direction, like a strain relief. |
| Settling | At rest within 0.6 s of release, with no visible bounce. |
| Sleeping | All speeds under threshold for 12 steps, then no simulation and no buffer upload. Touching an end, clip or tie wakes it. |
| Bad numbers | Non-finite values rebuild that cable from its last saved path and log once. |
| Node collision | Optional, Phase 4. Particles pushed out of rounded rectangles; uniform grid for lookup. |
| Cable-to-cable collision | None. Crossings show an outline gap so over and under stay readable. |

**Rendering:** centripetal Catmull-Rom through the particles, about 4 samples per segment, drawn as one ribbon mesh per cable with a shared shader. The shader handles edges, the crossing outline and slight cylindrical shading. That shading is cable material; the interface itself has no gradients.

## G. Architecture

```mermaid
flowchart LR
  Input[Pointer and keyboard] --> Interaction
  Interaction -->|transaction| Document
  Interaction -->|grab, move end| Cables[Cable simulation]
  Document -->|changes| Cables
  Document -->|changes| Renderer
  Document -->|changes| UI[React panels and outline]
  Cables -->|positions| Renderer
  Cables -->|resting path only| Document
  Document --> Storage[Storage, import, export]
  Document -->|snapshot| Layout[Layout worker]
  Layout -->|proposal| Interaction
```

| State | Owner | Saved | Undoable |
|---|---|---|---|
| Document | `document/` | Yes | Yes |
| Selection, hover, tool, drag | `interaction/` | No | No |
| Particles, sleep state | `cables/` | No | No |
| Meshes, textures, viewport | `render/` | Viewport only | No |
| Theme, sound, motion, snapping | `settings/` | Yes, per device | No |

**Rules**

1. Only a transaction changes the document. One gesture is one transaction.
2. The simulation may write one field, a cable's resting `path`. It can never touch nodes, ports or connections.
3. History stores before and after document references. When a cable comes to rest, its path is folded into the entry that caused it. Any unsettled path is flushed before a new transaction opens.
4. Undo restores saved paths with a 150 ms blend, not a re-simulation, so the result is exact.
5. Opening a file places cables on their saved paths, asleep. Nothing moves on load.

## H. Document schema, version 1

```ts
type Doc = {
  schema: 1; id: string; name: string; createdAt: string; updatedAt: string
  nodes: Record<Id, Node>; connections: Record<Id, Connection>
  groups: Record<Id, Group>; bundles: Record<Id, Bundle>
  cableOrder: Id[]                          // bottom to top
  settings: { grid: number | null; slack: number; collide: boolean }
  viewport: { x: number; y: number; zoom: number }
}
type Node = { id; preset: string; name; description; x; y; w; h
  color; icon; locked: boolean; groupId?: Id; ports: Port[]; meta: Record<string, string> }
type Port = { id; name; side: 'left'|'right'|'top'|'bottom'
  dir: 'in'|'out'|'both'; type: string; capacity: number | null }
type Connection = { id; from: End; to: End; directed: boolean; label; color; category
  cable: { path: Point[]; length: number; clips: Clip[]; bundleId?: Id }; meta }
type End = { nodeId: Id; portId: Id }
type Clip = { id: Id; x: number; y: number; locked: boolean }
type Bundle = { id; name; color?: string; ties: Clip[]; members: Id[] }  // members = lane order
type Group = { id; name; color }            // membership lives on the node only
```

- `path` is simplified to 16 points or fewer. Particles are never saved.
- Presets are data files. Adding one touches no engine code.
- Import order: size limit (10 MB), parse, validate, migrate, check references, then load. Limits: 2,000 nodes and 5,000 connections. A failed import leaves the open workspace alone.

## I. Interaction design

No tool modes except holding Space to pan. What you press on decides what happens.

| Goal | Action | Keyboard or non-drag route |
|---|---|---|
| Create a node | Double-click empty canvas and type a name | `N`, or the library |
| Connect | Drag from a port; compatible ports open, the plug is drawn in within 28 px, release to seat it | `C` on a node, choose target and port from a list |
| Connect to nothing | Release on empty canvas: menu of nodes to create, already connected. `Esc` cancels. | Same menu |
| Invalid target | Port stays closed, reason beside the pointer, cable returns | Reason shown in the list |
| Move a cable | Grab anywhere and pull. It stays. | Arrow keys on a selected clip |
| Trace | Press a cable: both ends light, others dim | `T` |
| Clip | Double-click a cable; drag to move; double-click to remove | Context menu |
| Unplug | Drag the plug off its port | `Delete` on the connection |
| Bundle | Select cables, `B`. They converge into lanes through a tie. | Same |
| Group | `Ctrl+G`. Dragging one member moves only that node; dragging the group label moves all. | Same |
| Pan, zoom, fit | Wheel or trackpad, `Ctrl`+wheel at pointer | `+`, `-`, `Shift+1` |
| Undo, redo | | `Ctrl+Z`, `Ctrl+Shift+Z` |
| Find or run anything | | `Ctrl+K` |

**Untangle command:** ELK proposes positions, shown as ghosts with crossings and total cable length before and after. Apply or cancel; applying is one undo step. Locked nodes don't move. ELK has no simple way to hold arbitrary nodes still, so the rest is laid out and then fitted around them. The preview says when a proposal is no better.

**Sound:** short synthesized clicks (seat, unseat, clip, tie, reject), created after the first interaction. Volume, mute and per-sound switches. Every sound has a visual equivalent.

**Reduced motion:** cables go straight to rest and layout changes are immediate.

## J. Visual direction

| Direction | Character | Verdict |
|---|---|---|
| **Patch bay** | Matte hardware, crisp ports, colour only in cables | Chosen |
| Drafting table | Thin rules, measured grid, fine cables | Calm, but cables lose their weight |
| Workbench | Shadows, blocks, thick cables | Tactile, but close to a toy |

- **Layout:** the canvas fills the window. A slim top bar holds the workspace name, search and zoom. A narrow rail opens the library. The inspector appears only with a selection. No permanent status bar: counts live in the workspace menu.
- **Nodes:** flat faceplates, 4 px corners, no shadow at rest. Ports are recessed rings along the edge, with a shape per direction so colour is never the only cue.
- **Colour:** neutral greys for the interface. Eight cable colours, checked for contrast and colour-blind separation in both themes. Selection uses an outline, not a ninth colour.
- **Themes:** designed separately. Dark is a graphite panel, light is a pale anodized one. Cables shift lightness to keep the same presence.
- **Type:** Archivo variable (open licence). Its width axis suits narrow node labels. Compared against two alternatives on real node labels in Phase 6 before it is final.
- **Icons:** Lucide for the interface, at one size and stroke. Small custom set for ports, clips and ties.
- **Motion:** 120 to 200 ms for panels, none for frequent keyboard actions. Physical movement belongs to cables.
- **Copy:** sentence case, no filler, no em dashes.

## K. MVP scope

**Required:** everything in your section 30 list, plus three small additions the table model needs: saved cable shape, tug to trace, and reset cable.

**Optional, in this order, only if the core is stable:** command palette, node collision, PNG export, workspace analysis (counts, cycles, crossings), thumbnails, minimap.

**Excluded:** your full exclusion list, plus:

| Not building | Reason |
|---|---|
| Organization score | A single number implies that complex diagrams are bad. Plain counts say more. |
| Sound for cable tension | Continuous sound becomes tiring |
| Offline install (PWA) | Revisit after the MVP; local saving already works |
| Bundle collapse | Hides connections. Revisit after testing. |

## L. Roadmap

Times are my own working time, including tests and visual checks. Your review time is extra.

| Phase | Deliverable | Done when | Main risk | Estimate |
|---|---|---|---|---|
| 0. Preproduction | This plan | You approve it | | Done |
| **1. Cable prototype** | Section below | Overnight rule 1 passes; you confirm in the morning | Settling and feel | 45 min |
| 2. Workspace | Canvas, pan, zoom, nodes, selection, document store, history core | 50 nodes drag smoothly; zoom stays under the pointer; one drag is one undo | Text clarity when zoomed | 45 min |
| 3. Connections | Ports, rules, snapping, unplug, inspector fields | Invalid connections never change the document; works by keyboard | Snapping too strong | 45 min |
| 4. Organization | Clips, bundles, groups, optional collision | Clips and ties survive reload and undo; every bundled cable is traceable | Lane order and jitter | 1 h |
| 5. Productivity | Menus, shortcuts, workspaces, saving, JSON, Untangle | Export then import gives an identical document; layout can be cancelled and undone | Data loss | 1 h 15 min |
| 6. Refinement | Final look, themes, sound, library, two examples, settings, screen-reader outline | Design audit and accessibility checks pass in both themes | Generic look | 1 h 15 min |
| 7. Hardening | Benchmarks, profiling, Chrome, Firefox, WebKit | Section M targets met or the gap reported | Slower browsers | 1 h |
| 8. Small trial | 3 to 5 people do a real task here and in their usual tool | You know whether physics helped them organize | Novelty mistaken for value | Depends on people |
| 9. Later | Tauri, imports (npm, Docker Compose), more templates | Chosen from trial results | Scope | |

Phases run in order; each needs the previous one. Unit tests are written with the code, and every phase ends with the browser suite passing.

### Phase 1 in detail

A single page: four nodes, five cables, a tuning panel. Plain TypeScript and Pixi, no React.

1. Set up the project, tests and lint. Save this plan as `docs/PLAN.md`.
2. `src/cables/solver.ts`, test first: pinned ends, distance, reach limit, bend, friction, sleep.
3. `src/cables/ribbon.ts`: smooth curve and ribbon mesh.
4. Grab at any point, drag nodes, unplug and reseat an end with basic snapping.
5. Tuning panel: friction, drag, slack, bend, substeps, plus a frame-time readout.
6. A switch to plain Verlet with relaxation, so you can compare.
7. Measure, tune, record drags for review, and keep the page for you to try.

`src/cables/` is written to keep. The page is throwaway; the tuning panel moves into the app as a developer panel.

**Go or no-go:** the physics checks in section M pass, and in recorded drags grabbing is immediate, release is calm, and cables stay where they are put. If two tuning rounds don't get there, I stop. Your own feel test happens in the morning.

## M. Performance and testing

**Reference machines:** a desktop with a dedicated graphics card at 1920x1080 and 60 Hz, and the same machine on integrated graphics as the low end.

| Scenario | Target |
|---|---|
| 50 nodes, 100 cables, dragging a node with 10 cables | p95 frame at or under 16.7 ms, p99 under 25 ms |
| Same, all 100 cables awake | Simulation p95 under 2 ms |
| 250 nodes, 500 cables, pan and zoom | p95 at or under 16.7 ms, cables asleep |
| 1,000 nodes, 2,000 cables | Usable; measured and reported, no promise |
| Idle for 5 s | No simulation and no redraws |
| Pointer to visible movement | Within 2 frames |
| 10 minutes of scripted editing | No steady memory growth |

**If a target is missed, in order:** profile, cull off-screen cables, fewer curve samples when zoomed out, fewer particles, batched meshes, then a worker. Nothing earlier than its evidence.

| Layer | Covers |
|---|---|
| Unit | Document operations, port rules, deletion, bundles, migration |
| Property (fast-check) | Any action sequence then full undo gives the original document; export and import round-trip; no action leaves a dangling reference |
| Physics | Ends never separate; stretch under 5% normal and 15% violent; rest within 0.6 s; same result at 30, 60 and 144 Hz; recovery from bad values |
| Browser (Playwright) | Create, connect, bundle, save, reload, import, shortcuts, through a test hook that maps node and port names to screen positions |
| Visual | Screenshots with cables at rest, both themes |

Benchmarks run alone and never in parallel with other work, so the numbers stay reliable. Other suites run side by side.

**Saving:** automatic 500 ms after a change and when the tab is hidden, with the last 10 snapshots kept per workspace. The app requests persistent storage. Safari can [clear site data after seven days without use](https://web.dev/articles/storage-for-the-web), so it also reminds you to export there.

**Accessibility:** a real DOM outline of nodes and connections, synced with canvas selection both ways, the [approach Figma describes](https://www.figma.com/blog/building-accessibility-into-a-canvas-based-product/).

**Security:** no network requests, no analytics, user text only ever set as text, strict content policy.

## N. Risks

| Risk | Response |
|---|---|
| Cables never quite settle (seen in my test) | Friction after solving, a static threshold, a rest-time test |
| Physics gets in the way | Cables never move nodes. A "still" setting removes movement altogether. |
| Undo conflicts with cables still moving | Rules 3 and 4 in section G, plus property tests |
| Physics changes the graph | Only `path` is writable from the simulation |
| Large workspaces slow down | Sleeping by default, measured targets |
| Collision looks wrong | Off by default, optional |
| Data loss | Snapshots, validated import, export reminder |
| Generic look | Direction fixed now, design audit in Phase 6 |
| Scope growth | Section K is the contract. Additions need your approval. |
| Pleasant but not useful | Phase 8 compares it with people's normal tool |

## O. Costs

Required: **none**. All packages are free, and the app is a static site that fits free hosting. Optional, approximate and to be checked before buying: a domain at about 10 to 15 USD a year, Apple's developer programme at about 99 USD a year for signed Mac builds, and a Windows signing certificate. Cloud sync is not planned.

## P. Repository structure

```text
src/
  document/      schema, transactions, history, port rules, migrations
  cables/        solver, lay path, sleep, collision, ribbon geometry
  render/        Pixi scene, viewport, nodes, cable meshes
  interaction/   pointer, keyboard, snapping, selection
  layout/        ELK worker, metrics
  storage/       workspaces, import, export
  audio/         synthesized sounds
  ui/            React panels, menus, outline
  settings/
  presets/       node presets and example workspaces, data only
bench/           reproducible workspaces and runner
tests/           browser and visual tests
docs/            PLAN, PROGRESS, ARCHITECTURE, PHYSICS, SCHEMA, DECISIONS
README.md  PRODUCT.md  DESIGN.md  AGENTS.md  CHANGELOG.md
```

`document/` and `cables/` import nothing from Pixi or React. A lint rule enforces it. I reduced the 16 suggested documents to 11, because overlapping files go stale. Each is written when its subject exists.

## Q. Decisions for you

Approving accepts every default. They are what I will use overnight, and all can be changed later.

| Decision | Default | Alternative |
|---|---|---|
| Local commits | At each checkpoint | You commit |
| Prototype comparison | XPBD against Verlet, table only | Add a hanging mode |
| Cables and nodes | Cables pass beneath node bodies; a grabbed cable rises on top | Always on top |
| Moving one group member | Moves only that node | Moves the group |
| Layout engine licence | Accept ELK (EPL-2.0), fine for this use | Dagre (MIT), weaker with ports |
| Name | Keep "Untangle" as a working title; it is also the name of an existing puzzle type | Rename before publishing |

---

## Verification for Phase 1

1. `pnpm test`: solver checks for ends, stretch, rest time, frame-rate independence and recovery.
2. `pnpm bench`: 100 cables awake and idle, compared with section M.
3. `pnpm test:e2e`: grab, drag, release, unplug and reseat, with screenshots before and after.
4. I drive the page in the in-app browser and check the console for errors.
5. In the morning you run `pnpm dev` and handle the cables yourself.

Later phases repeat steps 1 to 4 against their own "done when" column, plus section M's benchmarks in Phase 7.
