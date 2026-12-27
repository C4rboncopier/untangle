# Untangle

A diagram workspace where the connections are cables. Grab one anywhere, pull it aside, and it stays
where you leave it. Clip it, tie it to others, or plug it in somewhere else.

![A shop backend drawn in Untangle, dark theme](docs/images/shop-dark.png)

It runs in the browser on a desktop computer. There is no account and no server: workspaces are kept
in the browser and can be saved as files.

## Run it

You need Node 24 and pnpm 12.

```sh
pnpm install
pnpm dev
```

Open http://localhost:5173 and pick one of the two examples. `pnpm build` writes the finished app to
`dist/`, which any static web host can serve.

## Use it

| To                        | Do this                                                                             |
| ------------------------- | ----------------------------------------------------------------------------------- |
| Add a node                | Double-click the table, or press `N`. `A` opens the library.                        |
| Connect                   | Drag from a port to another. Dropped on the table, it offers new nodes.             |
| Connect without dragging  | Select a node and press `C`                                                         |
| Unplug                    | Drag the plug away from its port                                                    |
| Move a cable              | Grab it anywhere and pull                                                           |
| Clip a cable to the table | Double-click it. Double-click the clip to remove it.                                |
| Bundle cables             | Select them and press `B`. Do the same with a loose cable and a tied one to add it. |
| Follow a connection       | Select a cable or node and press `T`                                                |
| Group nodes               | Select them and press `Ctrl+G`                                                      |
| Tidy everything           | Press `U`, look at the result, then keep it or put it back                          |
| Move the view             | Scroll, or hold `Space` and drag. `Ctrl` and scroll zooms.                          |
| Find or run anything      | Press `Ctrl+K`                                                                      |

`?` lists every shortcut. On a Mac, `Ctrl` is `Cmd`.

Settings hold the theme, high contrast, text size, reduced motion, snapping and sounds. The outline
(`O`) lists nodes and connections as text, for screen readers and for anyone who prefers a list.

![An office network with four bundled cables, light theme](docs/images/office-light.png)

## Limits

- A workspace holds up to 2,000 nodes and 5,000 connections.
- Workspaces live in one browser on one computer. Export a file to move or back one up.
- Cables pass beneath nodes and across each other. They don't collide.
- It is built for a mouse or trackpad and a keyboard, not for phones.

## Work on it

```sh
pnpm test           # physics, document and layout
pnpm test:e2e       # the app in Chromium
pnpm test:browsers  # the same in Firefox and WebKit
pnpm test:build     # the finished app under its content policy
pnpm lint
pnpm typecheck
```

The browser tests need `pnpm exec playwright install` once. The benchmarks are `pnpm bench` (physics),
`pnpm bench:app` (the finished app on your graphics card) and `pnpm bench:memory`. Run them alone.

| Document                                     | About                                 |
| -------------------------------------------- | ------------------------------------- |
| [PRODUCT.md](PRODUCT.md)                     | What it is for and what it leaves out |
| [DESIGN.md](DESIGN.md)                       | Look, motion, sound and wording       |
| [AGENTS.md](AGENTS.md)                       | Rules for changing the code           |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | How the parts fit, and measured speed |
| [docs/PHYSICS.md](docs/PHYSICS.md)           | How the cables work                   |
| [docs/SCHEMA.md](docs/SCHEMA.md)             | The file format                       |
| [docs/DECISIONS.md](docs/DECISIONS.md)       | What was chosen and why               |
| [docs/PROGRESS.md](docs/PROGRESS.md)         | What is done and what is next         |
| [docs/TRIAL.md](docs/TRIAL.md)               | How to try it with a few people       |

Built with TypeScript, PixiJS, React, Zustand, Base UI and ELK. ELK is licensed under EPL-2.0 or
GPL-3.0-or-later. Untangle is licensed under GPL-3.0; see [LICENSE](LICENSE).
