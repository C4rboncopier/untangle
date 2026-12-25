import { createStore } from 'zustand/vanilla'
import { layPath } from '../cables/geometry'
import { defaultTuning } from '../cables/tuning'
import { CableWorld } from '../cables/world'
import { endPoint, holdsFor } from '../document/holds'
import { type Bounds, boundsOf, portPoint } from '../document/layout'
import { addNode, connect, createNode, newId } from '../document/ops'
import { canConnect, findPort, orient, roomFor } from '../document/rules'
import { type Picked, pick } from '../document/select'
import { type Change, DocumentStore } from '../document/store'
import type { Connection, Doc, End, Id, Node, NodeTemplate, Point } from '../document/types'
import { Pointer } from '../interaction/pointer'
import { genericNode } from '../presets/nodes'
import { FrameLoop } from '../render/loop'
import { cableColors, paletteFor, type ThemeName } from '../render/palette'
import { Scene } from '../render/scene'
import { type View, Viewport } from '../render/viewport'
import type { SettingsStore, SoundName } from '../settings/settings'
import type { Session } from './session'
import { createUi } from './ui'

/** Undo, redo and cancel show the change as a short movement, ms. */
const BLEND = 150
const SEAT_TIME = 0.14
const ZOOM_TIME = 0.18

interface SeatingPlug {
  id: Id
  which: 0 | 1
  from: Point
  time: number
}

/**
 * Joins the document, the cables and the screen. The document is the truth. This class passes
 * its changes on to the simulation and the scene, and passes resting cable shapes back.
 */
export class Workspace {
  readonly ui = createUi()
  readonly view = new Viewport()
  readonly world = new CableWorld({ ...defaultTuning })
  readonly store: DocumentStore
  readonly loop: FrameLoop
  scene!: Scene
  pointer!: Pointer
  host!: HTMLElement
  /** Keeps the document saved. Set at startup. */
  session!: Session
  /** Plays a sound. Set by the audio module. */
  sound: (name: SoundName) => void = () => {}
  /** The view as shown, for the interface to follow. */
  readonly shown = createStore<View>(() => ({ x: 0, y: 0, zoom: 1 }))
  /** A cable being drawn from a port, not in the document yet. */
  draft: { id: Id; from: End } | null = null
  /** The end of a cable in the user's hand. The document does not place it meanwhile. */
  heldPlug: { id: Id; which: 0 | 1 } | null = null
  private seating: SeatingPlug[] = []
  private readonly rested = new Set<Id>()
  private flight: { from: View; to: View; time: number } | null = null
  private readonly cleanup: (() => void)[] = []

  constructor(
    doc: Doc,
    readonly settings: SettingsStore,
  ) {
    this.store = new DocumentStore(doc)
    this.world.onRest = (id) => this.rested.add(id)
    this.loop = new FrameLoop((dt) => this.frame(dt))
    this.store.flush = () => {
      const moving: [Id, Point[]][] = []
      for (const id of this.world.ids()) {
        if (this.world.get(id)?.awake && this.doc.connections[id]) {
          moving.push([id, this.world.path(id)])
        }
      }
      this.store.settlePaths(moving)
    }
  }

  get doc(): Doc {
    return this.store.doc
  }

  /** Puts the canvas on the page and starts listening. */
  async attach(host: HTMLElement): Promise<void> {
    this.host = host
    this.view.resize(host.clientWidth, host.clientHeight)
    this.view.set(this.doc.viewport)
    this.world.tuning.slack = this.doc.settings.slack
    for (const c of Object.values(this.doc.connections)) this.addCable(c, this.doc)
    this.scene = await Scene.create(this.world, this.view)
    host.prepend(this.scene.canvas)
    const { canvas } = this.scene
    canvas.tabIndex = 0
    canvas.setAttribute('role', 'application')
    canvas.setAttribute('aria-label', 'Diagram. Press O for a list of its nodes and connections.')
    this.pointer = new Pointer(this)

    const resize = new ResizeObserver(() => {
      this.view.resize(host.clientWidth, host.clientHeight)
      this.scene.resize()
      this.viewMoved()
      this.loop.request()
    })
    resize.observe(host)
    const dark = matchMedia('(prefers-color-scheme: dark)')
    const applyLook = () => this.applyLook()
    dark.addEventListener('change', applyLook)
    this.cleanup.push(
      () => resize.disconnect(),
      () => dark.removeEventListener('change', applyLook),
      this.settings.subscribe(applyLook),
      this.store.subscribe((change) => this.sync(change)),
      this.ui.subscribe((s, old) => {
        if (s.selected !== old.selected || s.trace !== old.trace) this.mark()
      }),
      () => this.pointer.destroy(),
      () => this.loop.stop(),
      () => this.scene.destroy(),
    )
    this.applyLook()
    this.scene.sync(this.doc)
    this.viewMoved()
    this.loop.request()
  }

  destroy(): void {
    for (const stop of this.cleanup.reverse()) stop()
    this.cleanup.length = 0
  }

  get theme(): ThemeName {
    const { theme } = this.settings.getState()
    if (theme !== 'system') return theme
    return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  }

  get stillMotion(): boolean {
    const { motion } = this.settings.getState()
    if (motion !== 'system') return motion === 'reduced'
    return matchMedia('(prefers-reduced-motion: reduce)').matches
  }

  private applyLook(): void {
    const { textScale, highContrast } = this.settings.getState()
    const root = document.documentElement
    root.dataset.theme = this.theme
    root.dataset.motion = this.stillMotion ? 'reduced' : 'full'
    root.dataset.contrast = highContrast ? 'high' : 'normal'
    root.style.setProperty('--text-scale', String(textScale))
    this.scene.fadeTime = this.stillMotion ? 0 : 0.12
    const palette = paletteFor(this.theme, highContrast)
    // The interface shows the same cable colors as the table.
    root.style.setProperty('--canvas', palette.canvas)
    for (const [name, hex] of Object.entries(palette.cables)) {
      root.style.setProperty(`--${name}`, hex)
    }
    this.scene.setLook(palette, textScale)
    this.loop.request()
  }

  // Selection

  get selected(): ReadonlySet<Id> {
    return this.ui.getState().selected
  }

  picked(): Picked {
    return pick(this.doc, this.selected)
  }

  select(ids: Iterable<Id>): void {
    const next = new Set(ids)
    const now = this.selected
    if (next.size === now.size && [...next].every((id) => now.has(id))) return
    this.ui.setState({ selected: next, ...(next.size === 0 && { trace: false }) })
  }

  toggle(id: Id): void {
    const next = new Set(this.selected)
    if (!next.delete(id)) next.add(id)
    this.select(next)
  }

  /** Ids that stay bright when tracing the given cables or nodes. */
  traced(ids: Iterable<Id>): Set<Id> {
    const lit = new Set<Id>()
    const { nodes, connections } = pick(this.doc, new Set(ids))
    const own = new Set(nodes.map((n) => n.id))
    for (const n of nodes) lit.add(n.id)
    const reached = Object.values(this.doc.connections).filter(
      (c) => own.has(c.from.nodeId) || own.has(c.to.nodeId),
    )
    for (const c of [...connections, ...reached]) {
      lit.add(c.id).add(c.from.nodeId).add(c.to.nodeId)
    }
    return lit
  }

  /** Updates what is highlighted from the selection and the cable in hand. */
  mark(): void {
    const { marks } = this.scene
    marks.selected = this.selected
    const held = this.world.grabbedId
    if (held) marks.lit = this.traced([held])
    else marks.lit = this.ui.getState().trace ? this.traced(this.selected) : null
    this.loop.request()
  }

  // Document to cables and screen

  private sync({ kind, doc, before }: Change): void {
    if (kind === 'settle') return
    const jump = kind === 'undo' || kind === 'redo' || kind === 'cancel' || kind === 'load'
    if (jump) {
      this.seating = []
      this.rested.clear()
      this.heldPlug = null
      this.endDraft()
      this.scene.startGlide(kind === 'load' || this.stillMotion ? 0 : BLEND)
    }
    if (kind === 'load') this.view.set(doc.viewport)
    this.world.tuning.slack = doc.settings.slack
    for (const id of [...this.world.ids()]) {
      if (!doc.connections[id] && id !== this.draft?.id) this.world.remove(id)
    }
    for (const c of Object.values(doc.connections)) this.syncCable(c, doc, before, kind)
    this.scene.sync(doc)
    const live = [...this.selected].filter((id) => exists(doc, id))
    if (live.length !== this.selected.size) this.select(live)
    if (kind === 'load') this.viewMoved()
    this.loop.request()
  }

  private addCable(c: Connection, doc: Doc): void {
    const start = endPoint(doc, c.from)
    const end = endPoint(doc, c.to)
    if (!start || !end) return
    const holds = holdsFor(doc, c.id)
    this.world.add({ id: c.id, start, end, path: c.cable.path, holds, slack: c.cable.slack })
  }

  private syncCable(c: Connection, doc: Doc, before: Doc, kind: Change['kind']): void {
    const cable = this.world.get(c.id)
    if (!cable) {
      this.addCable(c, doc)
      return
    }
    const old = before.connections[c.id]
    const same =
      c === old &&
      doc.nodes[c.from.nodeId] === before.nodes[c.from.nodeId] &&
      doc.nodes[c.to.nodeId] === before.nodes[c.to.nodeId] &&
      doc.bundles === before.bundles
    const jump = kind === 'undo' || kind === 'redo' || kind === 'cancel' || kind === 'load'
    if (same && !(jump && cable.awake)) return

    const holds = holdsFor(doc, c.id)
    const ends = [endPoint(doc, c.from), endPoint(doc, c.to)] as const
    const loose = (which: 0 | 1) =>
      (this.heldPlug?.id === c.id && this.heldPlug.which === which) ||
      this.seating.some((s) => s.id === c.id && s.which === which)
    if (!jump && ends[0] && ends[1] && !loose(0) && !loose(1)) {
      this.world.carry(c.id, ends[0], ends[1], holds)
    }
    for (const which of [0, 1] as const) {
      const at = ends[which]
      if (at && !loose(which)) this.world.setEnd(c.id, which, at)
    }
    this.world.setSlack(c.id, c.cable.slack)
    if (jump) {
      this.world.place(c.id, c.cable.path, holds)
      return
    }
    const steady =
      kind === 'preview' &&
      holds.length === cable.holds.length &&
      holds.every((h, i) => h.id === cable.holds[i].id)
    if (steady) for (const h of holds) this.world.moveHold(c.id, h.id, h)
    else this.world.setHolds(c.id, holds)
    if (old && c.cable.path.length === 0 && old.cable.path.length > 0) this.world.tidy(c.id)
  }

  /** Shows an edit as one smooth movement, with the cables it changes put straight in place. */
  glideTo(ms: number, change: () => void): void {
    this.scene.startGlide(this.stillMotion ? 0 : ms)
    const before = this.doc
    change()
    for (const c of Object.values(this.doc.connections)) {
      if (c === before.connections[c.id] && !this.world.get(c.id)?.awake) continue
      this.world.place(c.id, c.cable.path, holdsFor(this.doc, c.id))
    }
    this.loop.request()
  }

  // Frames

  private frame(dt: number): boolean {
    this.fly(dt)
    const dragging = this.pointer.tick(dt)
    this.seat(dt)
    this.world.step(dt)
    if (this.stillMotion && !dragging) {
      for (let i = 0; i < 120 && this.world.awakeCount > 0; i++) this.world.step(1 / 60)
    }
    if (this.rested.size > 0) {
      const paths = [...this.rested]
        .filter((id) => this.doc.connections[id] && id !== this.world.grabbedId)
        .map((id) => [id, this.world.path(id)] as const)
      this.rested.clear()
      this.store.settlePaths(paths)
    }
    const drawing = this.scene.render(dt)
    return (
      drawing ||
      dragging ||
      this.world.awakeCount > 0 ||
      this.seating.length > 0 ||
      this.flight !== null
    )
  }

  /** Lets a plug finish its way into its port. */
  seatPlug(id: Id, which: 0 | 1): void {
    const end = this.world.end(id, which)
    this.seating.push({ id, which, from: { x: end.x, y: end.y }, time: 0 })
    this.loop.request()
  }

  private seat(dt: number): void {
    for (const s of this.seating) {
      const c = this.doc.connections[s.id]
      const port = c && endPoint(this.doc, s.which === 0 ? c.from : c.to)
      if (!port || !this.world.get(s.id)) {
        s.time = SEAT_TIME
        continue
      }
      s.time += this.stillMotion ? SEAT_TIME : dt
      const t = Math.min(1, s.time / SEAT_TIME)
      const k = 1 - (1 - t) ** 3
      this.world.setEnd(s.id, s.which, {
        x: t === 1 ? port.x : s.from.x + (port.x - s.from.x) * k,
        y: t === 1 ? port.y : s.from.y + (port.y - s.from.y) * k,
        dir: t > 0.6 ? port.dir : null,
      })
      if (t === 1) this.world.tidy(s.id)
    }
    this.seating = this.seating.filter((s) => s.time < SEAT_TIME)
  }

  // Drawing a new cable

  startDraft(from: End, at: Point): void {
    const start = endPoint(this.doc, from)
    const port = findPort(this.doc, from)
    if (!start || !port) return
    const id = newId()
    this.draft = { id, from }
    const end = { ...at, dir: null }
    const path = layPath(start, start.dir, end, null, this.world.tuning.slack)
    this.world.add({ id, start, end, path })
    this.scene.marks.raised = id
    this.scene.showDraft({
      id,
      from,
      to: { nodeId: '', portId: '' },
      directed: port.dir === 'out',
      label: '',
      color: this.nextColor(),
      category: '',
      cable: { path: [], slack: null, clips: [] },
      meta: {},
    })
    this.loop.request()
  }

  endDraft(): void {
    const { draft } = this
    if (!draft) return
    this.draft = null
    this.scene.marks.raised = null
    if (!this.doc.connections[draft.id]) {
      this.world.remove(draft.id)
      this.scene.hideDraft(draft.id)
    }
    this.loop.request()
  }

  /** Turns the cable being drawn into a connection. Returns false if the ports don't fit. */
  finishDraft(to: End, create?: Node): boolean {
    const { draft } = this
    if (!draft) return false
    const { id, from } = draft
    const color = this.nextColor()
    const label = create ? `Add ${create.name}` : 'Connect'
    let flipped = false
    const made = this.store.transact(label, (d) => {
      if (create) addNode(d, create)
      flipped = orient(d, from, to).from.portId !== from.portId
      const path = this.world.path(id)
      if (!canConnect(d, from, to).ok) return null
      // The cable already exists in the simulation. Turn it round if the document wants it so.
      if (flipped) {
        const { start, end } = this.world.get(id)!
        path.reverse()
        this.world.add({ id, start: { ...end }, end: { ...start }, path })
      }
      this.seating.push({
        id,
        which: flipped ? 0 : 1,
        from: { ...this.world.end(id, flipped ? 0 : 1) },
        time: 0,
      })
      return connect(d, from, to, color, path, id)
    })
    if (!made) this.seating = this.seating.filter((s) => s.id !== id)
    this.endDraft()
    if (made) {
      this.select([id])
      this.sound('seat')
    }
    return made !== null
  }

  /** The color used least so far, so neighbouring cables are easy to tell apart. */
  nextColor(): string {
    const used = new Map<string, number>()
    for (const c of Object.values(this.doc.connections)) {
      used.set(c.color, (used.get(c.color) ?? 0) + 1)
    }
    return [...cableColors].sort((a, b) => (used.get(a) ?? 0) - (used.get(b) ?? 0))[0]
  }

  // Adding things

  /** Adds a plain node and starts naming it. */
  addNodeHere(at: Point): void {
    this.createNode(genericNode, at)
  }

  /** Adds a node centered on a point and starts naming it. */
  createNode(template: NodeTemplate, at: Point, rename = true): Id | null {
    const node = createNode(template, at)
    node.x = Math.round(at.x - node.w / 2)
    node.y = Math.round(at.y - node.h / 2)
    const room = roomFor(this.doc, 1)
    if (!room.ok) {
      this.notify(room.reason)
      return null
    }
    this.store.transact(`Add ${template.name}`, (d) => {
      addNode(d, node)
    })
    this.select([node.id])
    this.ui.setState({ renaming: rename ? node.id : null })
    this.sound('place')
    return node.id
  }

  /** Adds a node with the dropped cable already plugged into it. */
  createConnected(template: NodeTemplate, at: Point): boolean {
    if (!this.draft) return false
    const room = roomFor(this.doc, 1, 1)
    if (!room.ok) {
      this.notify(room.reason)
      return false
    }
    const from = findPort(this.doc, this.draft.from)
    if (!from) return false
    const node = createNode(template, at)
    const fits = node.ports.find((p) => portsFit(from, p))
    if (!fits) return false
    const p = portPoint(node, fits)
    node.x = Math.round(node.x + at.x - p.x)
    node.y = Math.round(node.y + at.y - p.y)
    const done = this.finishDraft({ nodeId: node.id, portId: fits.id }, node)
    if (done) this.select([node.id])
    if (done) this.ui.setState({ renaming: node.id })
    return done
  }

  // View

  /** The middle of the view, moved down and right until a new node there covers no other. */
  freeSpot(): Point {
    const at = this.center()
    const nodes = Object.values(this.doc.nodes)
    const taken = () =>
      nodes.some((n) => Math.abs(n.x + n.w / 2 - at.x) < 30 && Math.abs(n.y + n.h / 2 - at.y) < 30)
    while (taken()) {
      at.x += 32
      at.y += 32
    }
    return at
  }

  /** The world position in the middle of the visible table. */
  center(): Point {
    return this.view.toWorld({ x: this.view.width / 2, y: this.view.height / 2 })
  }

  moveView(change: (view: Viewport) => void): void {
    this.flight = null
    change(this.view)
    this.viewMoved()
    this.loop.request()
  }

  private viewMoved(): void {
    const { x, y, zoom } = this.view
    const old = this.shown.getState()
    if (old.x === x && old.y === y && old.zoom === zoom) return
    this.shown.setState({ x, y, zoom })
  }

  /** Glides the view somewhere, or jumps when motion is reduced. */
  flyTo(to: View): void {
    if (this.stillMotion) {
      this.moveView((v) => v.set(to))
      return
    }
    const { x, y, zoom } = this.view
    this.flight = { from: { x, y, zoom }, to, time: 0 }
    this.loop.request()
  }

  zoomBy(factor: number): void {
    const next = new Viewport()
    next.resize(this.view.width, this.view.height)
    next.set(this.flight?.to ?? this.view)
    next.zoomAt({ x: next.width / 2, y: next.height / 2 }, factor)
    this.flyTo({ x: next.x, y: next.y, zoom: next.zoom })
  }

  /** Shows all content, or the given nodes. */
  fit(nodes: readonly Node[] = Object.values(this.doc.nodes)): void {
    const box = boundsOf(nodes)
    if (box) this.flyTo(this.view.fitted(box))
  }

  /** Brings a box into view without changing the zoom, if it is not visible already. */
  reveal(box: Bounds): void {
    const a = this.view.toScreen(box)
    const b = this.view.toScreen({ x: box.x + box.w, y: box.y + box.h })
    if (a.x >= 0 && a.y >= 0 && b.x <= this.view.width && b.y <= this.view.height) return
    const { zoom, width, height } = this.view
    this.flyTo({
      zoom,
      x: box.x + box.w / 2 - width / 2 / zoom,
      y: box.y + box.h / 2 - height / 2 / zoom,
    })
  }

  private fly(dt: number): void {
    const f = this.flight
    if (!f) return
    f.time += dt
    const t = Math.min(1, f.time / ZOOM_TIME)
    const k = 1 - (1 - t) ** 3
    // Moving the zoom evenly in powers keeps the speed steady to the eye.
    const zoom = f.from.zoom * (f.to.zoom / f.from.zoom) ** k
    const center = (v: View) => ({
      x: v.x + this.view.width / 2 / v.zoom,
      y: v.y + this.view.height / 2 / v.zoom,
    })
    const a = center(f.from)
    const b = center(f.to)
    this.view.set({
      zoom,
      x: a.x + (b.x - a.x) * k - this.view.width / 2 / zoom,
      y: a.y + (b.y - a.y) * k - this.view.height / 2 / zoom,
    })
    if (t === 1) {
      this.view.set(f.to)
      this.flight = null
    }
    this.viewMoved()
  }

  notify(text: string): void {
    this.ui.setState({ notice: { text, key: performance.now() } })
  }
}

function exists(doc: Doc, id: Id): boolean {
  if (doc.nodes[id] || doc.connections[id] || doc.groups[id]) return true
  const { clips, ties } = pick(doc, new Set([id]))
  return clips.length + ties.length > 0
}

/** Whether two ports could ever be joined, whatever else is plugged in. */
export function portsFit(
  a: { dir: string; type: string },
  b: { dir: string; type: string },
): boolean {
  if (a.dir === b.dir && a.dir !== 'both') return false
  return !a.type || !b.type || a.type === b.type
}
