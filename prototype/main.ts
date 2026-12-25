import { Application, Container, Graphics, Text } from 'pixi.js'
import { layPath, type Vec } from '../src/cables/geometry'
import { defaultTuning, type Tuning } from '../src/cables/tuning'
import { CableWorld } from '../src/cables/world'
import { CABLE_HALF, CableMaterial, CableMesh } from '../src/render/cableMesh'
import { FrameLoop } from '../src/render/loop'
import { stepVerlet } from './verlet'

interface Port {
  side: 'left' | 'right'
  offset: number
}
interface Box {
  name: string
  x: number
  y: number
  w: number
  h: number
  ports: Port[]
  view: Container
}
interface Link {
  id: string
  ends: [PortRef, PortRef]
  color: number
}
type PortRef = { box: number; port: number }

const BG = 0x1b1c1e
const SNAP = 28

const app = new Application()
await app.init({
  background: BG,
  resizeTo: window,
  antialias: true,
  preference: 'webgl',
  resolution: window.devicePixelRatio,
  autoDensity: true,
  autoStart: false,
})
document.body.prepend(app.canvas)

const tuning: Tuning = { ...defaultTuning }
const world = new CableWorld(tuning)
const material = new CableMaterial()
material.background = BG

const under = new Container()
const nodes = new Container()
const plugs = new Graphics()
const over = new Container()
app.stage.addChild(under, nodes, plugs, over)

const side = (n: number, s: 'left' | 'right'): Port[] =>
  Array.from({ length: n }, (_, i) => ({ side: s, offset: 44 + i * 24 }))
const make = (name: string, x: number, y: number, left: number, right: number): Box => ({
  name,
  x,
  y,
  w: 148,
  h: 44 + Math.max(left, right) * 24,
  ports: [...side(left, 'left'), ...side(right, 'right')],
  view: new Container(),
})
const boxes: Box[] = [
  make('Web client', 90, 120, 0, 2),
  make('Gateway', 430, 190, 3, 3),
  make('Accounts', 800, 90, 2, 1),
  make('Payments', 790, 400, 2, 1),
]
const links: Link[] = [
  {
    id: 'a',
    ends: [
      { box: 0, port: 0 },
      { box: 1, port: 0 },
    ],
    color: 0xf07a2e,
  },
  {
    id: 'b',
    ends: [
      { box: 0, port: 1 },
      { box: 1, port: 1 },
    ],
    color: 0xf2c230,
  },
  {
    id: 'c',
    ends: [
      { box: 1, port: 3 },
      { box: 2, port: 0 },
    ],
    color: 0x35b0a2,
  },
  {
    id: 'd',
    ends: [
      { box: 1, port: 4 },
      { box: 3, port: 0 },
    ],
    color: 0x4d8ff0,
  },
  {
    id: 'e',
    ends: [
      { box: 1, port: 5 },
      { box: 3, port: 1 },
    ],
    color: 0xe5524d,
  },
]

for (const b of boxes) {
  const face = new Graphics().roundRect(0, 0, b.w, b.h, 4).fill(0x2c2f32)
  const label = new Text({
    text: b.name,
    style: { fontFamily: 'system-ui, sans-serif', fontSize: 13, fontWeight: '600', fill: 0xe8eaeb },
    resolution: window.devicePixelRatio * 2,
  })
  label.position.set(14, 11)
  const sockets = new Graphics()
  for (const p of b.ports) {
    const x = p.side === 'left' ? 0 : b.w
    sockets.circle(x, p.offset, 7).fill(0x3d4145).circle(x, p.offset, 4).fill(0x141516)
  }
  b.view.addChild(face, label, sockets)
  b.view.position.set(b.x, b.y)
  nodes.addChild(b.view)
}

const portAt = (r: PortRef) => {
  const b = boxes[r.box]
  const p = b.ports[r.port]
  const left = p.side === 'left'
  return { x: b.x + (left ? 0 : b.w), y: b.y + p.offset, dir: { x: left ? -1 : 1, y: 0 } }
}

const meshes = new Map<string, CableMesh>()
for (const l of links) {
  const [s, e] = l.ends.map(portAt)
  world.add({ id: l.id, start: s, end: e, path: layPath(s, s.dir, e, e.dir, tuning.slack) })
  const mesh = new CableMesh(material, world.get(l.id)!)
  mesh.tint = l.color
  meshes.set(l.id, mesh)
  under.addChild(mesh)
}

type Drag =
  | { kind: 'node'; box: number; dx: number; dy: number }
  | { kind: 'cable'; id: string }
  | { kind: 'plug'; link: Link; which: 0 | 1; near: PortRef | null }
let drag: Drag | null = null
let pointer: Vec = { x: 0, y: 0 }
/** An unplugged end on its way back to a port. */
let returning: { link: Link; which: 0 | 1; from: Vec; t: number } | null = null
let verlet = false
const stats = { frame: 0, sim: 0, stretch: 0 }

const smooth = (t: number) => t * t * (3 - 2 * t)

function nearestPort(p: Vec): PortRef | null {
  let best: PortRef | null = null
  let distance = SNAP
  boxes.forEach((b, box) => {
    b.ports.forEach((_, port) => {
      const at = portAt({ box, port })
      const d = Math.hypot(at.x - p.x, at.y - p.y)
      if (d < distance) {
        distance = d
        best = { box, port }
      }
    })
  })
  return best
}

function syncEnds(): void {
  for (const l of links) {
    l.ends.forEach((ref, i) => {
      const which = i as 0 | 1
      if (drag?.kind === 'plug' && drag.link === l && drag.which === which) return
      if (returning?.link === l && returning.which === which) return
      world.setEnd(l.id, which, portAt(ref))
    })
  }
}

function movePlug(d: Extract<Drag, { kind: 'plug' }>): void {
  d.near = nearestPort(pointer)
  if (!d.near) {
    world.setEnd(d.link.id, d.which, { ...pointer, dir: null })
    return
  }
  const port = portAt(d.near)
  const gap = Math.hypot(port.x - pointer.x, port.y - pointer.y)
  const pull = smooth(Math.min(1, (SNAP - gap) / (SNAP - 9)))
  world.setEnd(d.link.id, d.which, {
    x: pointer.x + (port.x - pointer.x) * pull,
    y: pointer.y + (port.y - pointer.y) * pull,
    dir: pull > 0.6 ? port.dir : null,
  })
}

function drawPlugs(): void {
  plugs.clear()
  for (const l of links) {
    const c = world.get(l.id)!
    for (const [i, j] of [
      [0, 1],
      [c.n - 1, c.n - 2],
    ]) {
      const angle = Math.atan2(c.y[j] - c.y[i], c.x[j] - c.x[i])
      const cos = Math.cos(angle)
      const sin = Math.sin(angle)
      const at = (u: number, v: number) => ({
        x: c.x[i] + cos * u - sin * v,
        y: c.y[i] + sin * u + cos * v,
      })
      plugs
        .poly([at(-3, -5), at(9, -5), at(14, -3.6), at(14, 3.6), at(9, 5), at(-3, 5)])
        .fill(l.color)
      plugs.poly([at(-3, -5), at(0, -5), at(0, 5), at(-3, 5)]).fill({ color: 0, alpha: 0.35 })
    }
  }
}

const loop = new FrameLoop((dt) => {
  if (returning) {
    returning.t = Math.min(1, returning.t + dt / 0.18)
    const port = portAt(returning.link.ends[returning.which])
    const k = 1 - (1 - returning.t) ** 3
    world.setEnd(returning.link.id, returning.which, {
      x: returning.from.x + (port.x - returning.from.x) * k,
      y: returning.from.y + (port.y - returning.from.y) * k,
      dir: returning.t > 0.6 ? port.dir : null,
    })
    if (returning.t === 1) {
      world.tidy(returning.link.id)
      returning = null
    }
  }
  const before = performance.now()
  if (verlet) {
    for (const l of links) stepVerlet(world.get(l.id)!, Math.min(dt, 1 / 30))
  } else world.step(dt)
  stats.sim = performance.now() - before
  stats.frame = dt * 1000

  let stretch = 0
  for (const l of links) {
    const c = world.get(l.id)!
    meshes.get(l.id)!.shape(c.x, c.y, c.n)
    for (let i = 0; i < c.n - 1; i++) {
      const d = Math.hypot(c.x[i + 1] - c.x[i], c.y[i + 1] - c.y[i])
      stretch = Math.max(stretch, d / c.rest[i] - 1)
    }
  }
  stats.stretch = stretch
  drawPlugs()
  app.renderer.render(app.stage)
  report()
  return verlet || returning !== null || world.awakeCount > 0
})

const at = (e: PointerEvent): Vec => ({ x: e.clientX, y: e.clientY })

function hitPlug(p: Vec): Extract<Drag, { kind: 'plug' }> | null {
  for (const link of links.toReversed()) {
    const c = world.get(link.id)!
    for (const which of [0, 1] as const) {
      const i = which === 0 ? 0 : c.n - 1
      const j = which === 0 ? 1 : c.n - 2
      const mx = (c.x[i] + c.x[j]) / 2
      const my = (c.y[i] + c.y[j]) / 2
      if (Math.hypot(mx - p.x, my - p.y) < 11) return { kind: 'plug', link, which, near: null }
    }
  }
  return null
}

function hitBox(p: Vec): number {
  return boxes.findLastIndex(
    (b) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h,
  )
}

app.canvas.addEventListener('pointerdown', (e) => {
  pointer = at(e)
  app.canvas.setPointerCapture(e.pointerId)
  const plug = hitPlug(pointer)
  const box = hitBox(pointer)
  const cable = world.nearest(pointer, CABLE_HALF + 6)
  if (plug) {
    returning = null
    drag = plug
    over.addChild(meshes.get(plug.link.id)!)
  } else if (box >= 0) {
    drag = { kind: 'node', box, dx: pointer.x - boxes[box].x, dy: pointer.y - boxes[box].y }
  } else if (cable && world.grab(cable.id, pointer)) {
    drag = { kind: 'cable', id: cable.id }
    over.addChild(meshes.get(cable.id)!)
  }
  loop.request()
})

app.canvas.addEventListener('pointermove', (e) => {
  pointer = at(e)
  if (!drag) {
    const hot = hitPlug(pointer) || hitBox(pointer) >= 0 || world.nearest(pointer, CABLE_HALF + 6)
    app.canvas.style.cursor = hot ? 'grab' : 'default'
    return
  }
  app.canvas.style.cursor = 'grabbing'
  if (drag.kind === 'node') {
    const b = boxes[drag.box]
    b.x = pointer.x - drag.dx
    b.y = pointer.y - drag.dy
    b.view.position.set(b.x, b.y)
    syncEnds()
  } else if (drag.kind === 'cable') world.moveGrab(pointer)
  else movePlug(drag)
  loop.request()
})

const finish = () => {
  if (drag?.kind === 'cable') {
    world.release()
    under.addChild(meshes.get(drag.id)!)
  }
  if (drag?.kind === 'plug') {
    const { link, which, near } = drag
    if (near) link.ends[which] = near
    const end = world.end(link.id, which)
    returning = { link, which, from: { x: end.x, y: end.y }, t: 0 }
    under.addChild(meshes.get(link.id)!)
  }
  drag = null
  app.canvas.style.cursor = 'grab'
  loop.request()
}
app.canvas.addEventListener('pointerup', finish)
app.canvas.addEventListener('pointercancel', finish)

const panel = document.querySelector<HTMLFormElement>('#panel')!
const sliders: [keyof Tuning, string, number, number, number][] = [
  ['friction', 'Friction', 200, 9000, 100],
  ['drag', 'Damping', 0, 24, 0.5],
  ['stiffness', 'Stiffness', 0, 6000, 50],
  ['minRadius', 'Tightest bend', 4, 60, 1],
  ['slack', 'Slack when laid', 0, 0.4, 0.01],
  ['iterations', 'Solver passes', 1, 8, 1],
]
const inputs = new Map<keyof Tuning, { input: HTMLInputElement; out: HTMLOutputElement }>()
const intro = document.createElement('p')
intro.textContent = 'Drag a cable, a plug or a node.'
panel.append(intro)
for (const [key, name, min, max, step] of sliders) {
  const label = document.createElement('label')
  const out = document.createElement('output')
  const input = Object.assign(document.createElement('input'), { type: 'range', min, max, step })
  input.value = String(tuning[key])
  out.value = String(tuning[key])
  input.addEventListener('input', () => {
    tuning[key] = Number(input.value)
    out.value = input.value
  })
  label.append(name, out, input)
  panel.append(label)
  inputs.set(key, { input, out })
}
const check = document.createElement('label')
check.className = 'check'
const box = Object.assign(document.createElement('input'), { type: 'checkbox' })
box.addEventListener('change', () => {
  verlet = box.checked
  if (!verlet) for (const l of links) world.wake(l.id)
  loop.request()
})
check.append(box, 'Compare with plain Verlet')
const relay = Object.assign(document.createElement('button'), { type: 'button' })
relay.textContent = 'Lay cables again'
relay.addEventListener('click', () => {
  for (const l of links) world.tidy(l.id)
  loop.request()
})
const defaults = Object.assign(document.createElement('button'), { type: 'button' })
defaults.textContent = 'Default feel'
defaults.addEventListener('click', () => {
  Object.assign(tuning, defaultTuning)
  for (const [key, { input, out }] of inputs) {
    input.value = String(tuning[key])
    out.value = input.value
  }
})
const list = document.createElement('dl')
const cells = ['Cables moving', 'Simulation', 'Frame', 'Stretch'].map((name) => {
  const dt = document.createElement('dt')
  const dd = document.createElement('dd')
  dt.textContent = name
  list.append(dt, dd)
  return dd
})
panel.append(check, relay, defaults, list)

function report(): void {
  cells[0].textContent = `${verlet ? links.length : world.awakeCount} of ${links.length}`
  cells[1].textContent = `${stats.sim.toFixed(2)} ms`
  cells[2].textContent = `${stats.frame.toFixed(1)} ms`
  cells[3].textContent = `${(stats.stretch * 100).toFixed(1)}%`
}

window.addEventListener('resize', () => {
  app.resize()
  loop.request()
})
Object.assign(window, { proto: { world, boxes, links, stats, portAt } })
loop.request()
