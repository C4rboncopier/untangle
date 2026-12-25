import type { Workspace } from '../app/workspace'
import { endPoint, holdsFor } from '../document/holds'
import { type Bounds, boundsOf, portPoint } from '../document/layout'
import {
  addClip,
  disconnect,
  moveClip,
  moveNodes,
  moveTie,
  newId,
  raiseCable,
  reconnect,
  removeClip,
  removeTie,
  updateNode,
} from '../document/ops'
import { canConnect, findPort } from '../document/rules'
import type { End, Id, Point } from '../document/types'
import type { PortMark } from '../render/scene'
import { magnet, SNAP_DISTANCE, snapBox } from './snap'
import { isTyping } from './typing'

/** Movement before a press counts as a drag, screen px. */
const DRAG_START = 4
const ALIGN_REACH = 6
const EDGE = 26
const EDGE_SPEED = 620

export type Target =
  | { kind: 'plug'; id: Id; which: 0 | 1 }
  | { kind: 'port'; end: End }
  | { kind: 'clip'; id: Id; connection: Id }
  | { kind: 'tie'; id: Id; bundle: Id }
  | { kind: 'corner'; id: Id }
  | { kind: 'node'; id: Id }
  | { kind: 'cable'; id: Id; at: number }
  | { kind: 'group'; id: Id }

interface Drag {
  /** Whether nearing the edge of the window scrolls the table. */
  scrolls?: boolean
  start?(): void
  move(at: Point, e: PointerEvent): void
  drop(at: Point): void
  /** The press ended without moving. */
  click?(): void
  cancel(): void
}

/** Turns mouse and pen input into edits. What is pressed decides what happens; there are no modes. */
export class Pointer {
  /** Where the pointer is, in world px. */
  at: Point = { x: 0, y: 0 }
  private screen: Point = { x: 0, y: 0 }
  private drag: Drag | null = null
  private moved = false
  private from: Point = { x: 0, y: 0 }
  private last: PointerEvent | null = null
  private space = false
  private readonly canvas: HTMLCanvasElement
  private readonly abort = new AbortController()

  constructor(private readonly ws: Workspace) {
    this.canvas = ws.scene.canvas
    const { signal } = this.abort
    const on = <K extends keyof HTMLElementEventMap>(
      type: K,
      run: (e: HTMLElementEventMap[K]) => void,
    ) => this.canvas.addEventListener(type, run, { signal, passive: false })
    on('pointerdown', (e) => this.down(e))
    on('pointermove', (e) => this.move(e))
    on('pointerup', (e) => this.up(e))
    on('pointercancel', () => this.cancel())
    on('pointerleave', () => this.hover(null))
    on('dblclick', (e) => this.double(e))
    on('wheel', (e) => this.wheel(e))
    on('contextmenu', (e) => this.menu(e))
    addEventListener(
      'keydown',
      (e) => {
        if (e.code !== 'Space' || isTyping(e.target)) return
        // A focused button keeps its own use of the space bar.
        if (e.target instanceof HTMLButtonElement) return
        e.preventDefault()
        this.space = true
        this.cursor()
      },
      { signal },
    )
    addEventListener(
      'keyup',
      (e) => {
        if (e.code !== 'Space') return
        this.space = false
        this.cursor()
      },
      { signal },
    )
    addEventListener('blur', () => this.cancel(), { signal })
    // Only arriving with Tab shows the focus ring. Otherwise it would frame the table all day.
    let tabbed = false
    addEventListener('keydown', (e) => (tabbed = e.key === 'Tab'), { signal, capture: true })
    on('focus', () => this.canvas.toggleAttribute('data-tabbed', tabbed))
  }

  destroy(): void {
    this.abort.abort()
  }

  get busy(): boolean {
    return this.drag !== null
  }

  private portAt(p: Point): Target | null {
    const reach = 11 * Math.max(1, 1 / this.ws.view.zoom)
    for (const n of Object.values(this.ws.doc.nodes).reverse()) {
      if (!inside(p, n, reach)) continue
      for (const port of n.ports) {
        const at = portPoint(n, port)
        // Inside the node the sensitive area is deeper, so an occupied port can still be used.
        const depth = -((p.x - at.x) * at.dir.x + (p.y - at.y) * at.dir.y)
        const across = Math.abs((p.x - at.x) * at.dir.y) + Math.abs((p.y - at.y) * at.dir.x)
        if (depth >= -reach && depth <= reach && across <= reach) {
          return { kind: 'port', end: { nodeId: n.id, portId: port.id } }
        }
      }
    }
    return null
  }

  private nodeAt(p: Point): Target | null {
    const nodes = Object.values(this.ws.doc.nodes).reverse()
    const node = nodes.find((n) => inside(p, n, 0))
    return node ? { kind: 'node', id: node.id } : null
  }

  /**
   * The port or node a plug is let go on. Not the same as `target`, which finds plugs first: the one
   * in hand is always under the pointer.
   */
  private landing(p: Point): Target | null {
    return this.portAt(p) ?? this.nodeAt(p)
  }

  /** What is under a world position, nearest thing first. */
  target(p: Point): Target | null {
    const { doc, world, view, selected } = this.ws
    const loose = Math.max(1, 1 / view.zoom)

    const plugs = [...doc.cableOrder].reverse()
    // Overlapping plugs: a selected cable is the one the user means.
    plugs.sort((a, b) => Number(selected.has(b)) - Number(selected.has(a)))
    for (const id of plugs) {
      const c = world.get(id)
      if (!c) continue
      for (const which of [1, 0] as const) {
        const i = which === 0 ? 0 : c.n - 1
        const j = which === 0 ? 1 : c.n - 2
        const length = Math.hypot(c.x[j] - c.x[i], c.y[j] - c.y[i]) || 1
        const ux = (c.x[j] - c.x[i]) / length
        const uy = (c.y[j] - c.y[i]) / length
        const along = (p.x - c.x[i]) * ux + (p.y - c.y[i]) * uy
        const across = Math.abs((p.x - c.x[i]) * -uy + (p.y - c.y[i]) * ux)
        if (along >= 0 && along <= 20 * loose && across <= 9 * loose)
          return { kind: 'plug', id, which }
      }
    }

    const port = this.portAt(p)
    if (port) return port
    if (selected.size === 1) {
      const n = doc.nodes[[...selected][0]]
      if (n && !n.locked && Math.hypot(n.x + n.w - p.x, n.y + n.h - p.y) < 9 * loose) {
        return { kind: 'corner', id: n.id }
      }
    }
    const node = this.nodeAt(p)
    if (node) return node

    for (const c of Object.values(doc.connections)) {
      for (const k of c.cable.clips) {
        if (Math.hypot(k.x - p.x, k.y - p.y) <= 10 * loose) {
          return { kind: 'clip', id: k.id, connection: c.id }
        }
      }
    }
    for (const b of Object.values(doc.bundles)) {
      const half = (b.members.length * 9) / 2 + 4
      for (const t of b.ties) {
        const u = (p.x - t.x) * Math.cos(t.angle) + (p.y - t.y) * Math.sin(t.angle)
        const v = -(p.x - t.x) * Math.sin(t.angle) + (p.y - t.y) * Math.cos(t.angle)
        if (Math.abs(u) <= 7 * loose && Math.abs(v) <= half) {
          return { kind: 'tie', id: t.id, bundle: b.id }
        }
      }
    }
    const cable = world.nearest(p, 9 * loose)
    if (cable && doc.connections[cable.id]) return { kind: 'cable', id: cable.id, at: cable.at }
    for (const g of this.ws.scene.groupBoxes()) {
      if (inside(p, { x: g.x + 8, y: g.y + 4, w: g.labelWidth + 14, h: 26 }, 0)) {
        return { kind: 'group', id: g.id }
      }
    }
    return null
  }

  private locate(e: MouseEvent): void {
    const box = this.canvas.getBoundingClientRect()
    this.screen = { x: e.clientX - box.left, y: e.clientY - box.top }
    this.at = this.ws.view.toWorld(this.screen)
  }

  private down(e: PointerEvent): void {
    this.locate(e)
    this.canvas.focus({ preventScroll: true })
    this.ws.ui.setState({ hint: null, menu: null, renaming: null })
    if (this.drag || e.button === 2) return
    if (this.ws.draft) this.ws.endDraft()
    this.canvas.setPointerCapture(e.pointerId)
    this.from = this.screen
    this.moved = false
    this.last = e
    if (e.button === 1 || this.space) {
      e.preventDefault()
      this.drag = this.pan()
    } else if (this.ws.ui.getState().proposal) return
    else {
      const target = this.target(this.at)
      this.drag = target ? this.press(target, e.shiftKey) : this.marquee(e.shiftKey)
    }
    this.ws.scene.marks.hovered = null
    this.cursor()
    this.ws.loop.request()
  }

  private press(t: Target, extend: boolean): Drag {
    switch (t.kind) {
      case 'port':
        return this.fromPort(t.end)
      case 'plug':
        return this.unplug(t.id, t.which)
      case 'corner':
        return this.resize(t.id)
      case 'node':
        return this.carry(t.id, extend)
      case 'group':
        return this.carryGroup(t.id, extend)
      case 'clip':
        return this.slideClip(t.connection, t.id, extend)
      case 'tie':
        return this.slideTie(t.bundle, t.id, extend)
      case 'cable':
        return this.pull(t.id, extend)
    }
  }

  private move(e: PointerEvent): void {
    this.locate(e)
    this.last = e
    if (!this.drag) {
      this.hover(this.target(this.at))
      return
    }
    if (!this.moved) {
      const far = Math.hypot(this.screen.x - this.from.x, this.screen.y - this.from.y)
      if (far < DRAG_START) return
      this.moved = true
      this.drag.start?.()
      this.cursor()
    }
    this.drag.move(this.at, e)
    this.ws.loop.request()
  }

  private up(e: PointerEvent): void {
    this.locate(e)
    const { drag } = this
    if (!drag) return
    this.drag = null
    if (this.moved) drag.drop(this.at)
    else if (drag.click) drag.click()
    else drag.cancel()
    this.ws.scene.marks.guides = []
    this.ws.scene.marks.ports = []
    this.ws.mark()
    this.hover(this.target(this.at))
  }

  /** Abandons whatever is in progress. Returns whether there was anything. */
  cancel(): boolean {
    const { drag, ws } = this
    this.space = false
    this.drag = null
    ws.ui.setState({ hint: null })
    ws.scene.marks.guides = []
    ws.scene.marks.ports = []
    ws.scene.marks.marquee = null
    if (!drag) {
      if (!ws.draft) return false
      ws.endDraft()
      return true
    }
    drag.cancel()
    ws.mark()
    this.cursor()
    return true
  }

  /** Scrolls the table while something is held near the edge. Returns whether it is dragging. */
  tick(dt: number): boolean {
    if (!this.drag?.scrolls || !this.moved || !this.last) return false
    const { view } = this.ws
    const push = (at: number, size: number) =>
      at < EDGE
        ? Math.min(1, (EDGE - at) / EDGE)
        : -Math.min(1, Math.max(0, at - size + EDGE) / EDGE)
    const dx = push(this.screen.x, view.width) * EDGE_SPEED * dt
    const dy = push(this.screen.y, view.height) * EDGE_SPEED * dt
    if (dx === 0 && dy === 0) return false
    this.ws.moveView((v) => v.panBy(dx, dy))
    this.at = view.toWorld(this.screen)
    this.drag.move(this.at, this.last)
    return true
  }

  // Each kind of drag

  private pan(): Drag {
    let last = this.screen
    return {
      move: () => {
        this.ws.moveView((v) => v.panBy(this.screen.x - last.x, this.screen.y - last.y))
        last = this.screen
      },
      drop: () => {},
      cancel: () => {},
    }
  }

  private marquee(extend: boolean): Drag {
    const { ws } = this
    const start = this.at
    const base = extend ? ws.selected : new Set<Id>()
    return {
      scrolls: true,
      move: (p) => {
        const box: Bounds = {
          x: Math.min(start.x, p.x),
          y: Math.min(start.y, p.y),
          w: Math.abs(p.x - start.x),
          h: Math.abs(p.y - start.y),
        }
        ws.scene.marks.marquee = box
        const found = new Set(base)
        for (const n of Object.values(ws.doc.nodes)) {
          if (
            n.x < box.x + box.w &&
            n.x + n.w > box.x &&
            n.y < box.y + box.h &&
            n.y + n.h > box.y
          ) {
            found.add(n.id)
          }
        }
        // Cables count only when wholly inside, or every box would catch those passing through.
        for (const id of ws.world.ids()) {
          if (ws.doc.connections[id] && cableInside(ws, id, box)) found.add(id)
        }
        ws.select(found)
      },
      drop: () => {
        ws.scene.marks.marquee = null
      },
      click: () => {
        if (!extend) ws.select([])
      },
      cancel: () => {
        ws.scene.marks.marquee = null
        ws.select(base)
      },
    }
  }

  private carry(id: Id, extend: boolean): Drag {
    const { ws } = this
    const wasSelected = ws.selected.has(id)
    if (!wasSelected) ws.select(extend ? [...ws.selected, id] : [id])
    return this.carryNodes(
      () => ws.picked().nodes.map((n) => n.id),
      () => {
        if (extend && wasSelected) ws.toggle(id)
        else if (!extend) ws.select([id])
      },
    )
  }

  private carryGroup(id: Id, extend: boolean): Drag {
    const { ws } = this
    if (!extend) ws.select([id])
    return this.carryNodes(
      () =>
        Object.values(ws.doc.nodes)
          .filter((n) => n.groupId === id)
          .map((n) => n.id),
      () => extend && ws.toggle(id),
    )
  }

  private carryNodes(which: () => Id[], click: () => void): Drag {
    const { ws } = this
    const origin = this.at
    let ids: Id[] = []
    let box: Bounds | null = null
    let others: Bounds[] = []
    let doneX = 0
    let doneY = 0
    return {
      scrolls: true,
      start: () => {
        const all = which().map((id) => ws.doc.nodes[id])
        const free = all.filter((n) => !n.locked)
        if (free.length === 0 && all.length > 0) this.hint('Locked')
        ids = free.map((n) => n.id)
        box = boundsOf(free)
        const own = new Set(ids)
        const area = ws.view
        const near = (n: Bounds) =>
          inside(
            { x: n.x + n.w / 2, y: n.y + n.h / 2 },
            { x: area.x, y: area.y, w: area.width / area.zoom, h: area.height / area.zoom },
            200,
          )
        others = Object.values(ws.doc.nodes).filter((n) => !own.has(n.id) && near(n))
        ws.store.begin(ids.length > 1 ? 'Move nodes' : 'Move node')
      },
      move: (p, e) => {
        if (!box) return
        let dx = p.x - origin.x
        let dy = p.y - origin.y
        const moved = { ...box, x: box.x + dx, y: box.y + dy }
        const align = ws.settings.getState().alignNodes && !e.altKey
        const snap = snapBox(moved, align ? others : [], {
          reach: ALIGN_REACH / ws.view.zoom,
          grid: e.altKey ? null : ws.doc.settings.grid,
        })
        dx = Math.round(dx + snap.dx)
        dy = Math.round(dy + snap.dy)
        ws.scene.marks.guides = snap.guides
        const stepX = dx - doneX
        const stepY = dy - doneY
        doneX = dx
        doneY = dy
        ws.store.preview((d) => moveNodes(d, ids, stepX, stepY))
      },
      drop: () => {
        ws.ui.setState({ hint: null })
        ws.store.commit()
        if (ids.length > 0) ws.sound('place')
      },
      click,
      cancel: () => ws.store.cancel(),
    }
  }

  private resize(id: Id): Drag {
    const { ws } = this
    const start = this.at
    const { w, h } = ws.doc.nodes[id]
    return {
      start: () => ws.store.begin('Resize node'),
      move: (p) => {
        const grid = ws.doc.settings.grid
        const to = (v: number) => (grid ? Math.round(v / grid) * grid : Math.round(v))
        ws.store.preview((d) =>
          updateNode(d, id, { w: to(w + p.x - start.x), h: to(h + p.y - start.y) }),
        )
      },
      drop: () => ws.store.commit(),
      cancel: () => ws.store.cancel(),
    }
  }

  /** Takes hold of a cable. It stays where it is let go. */
  private pull(id: Id, extend: boolean): Drag {
    const { ws } = this
    const wasSelected = ws.selected.has(id)
    if (extend) ws.toggle(id)
    else if (!wasSelected) ws.select([id])
    ws.world.grab(id, this.at, 24 / Math.min(1, ws.view.zoom))
    ws.scene.marks.raised = id
    ws.mark()
    const end = () => {
      ws.world.release()
      ws.scene.marks.raised = null
    }
    return {
      scrolls: true,
      start: () => {
        ws.store.begin('Move cable')
        ws.sound('grab')
      },
      move: (p) => ws.world.moveGrab(p),
      drop: () => {
        end()
        ws.store.preview((d) => {
          d.connections[id].cable.path = ws.world.path(id)
          raiseCable(d, id)
        })
        ws.store.commit()
      },
      click: () => {
        end()
        if (!extend) ws.select([id])
      },
      cancel: () => {
        end()
        ws.store.cancel()
        ws.world.place(id, ws.doc.connections[id].cable.path, holdsFor(ws.doc, id))
      },
    }
  }

  private fromPort(from: End): Drag {
    const { ws } = this
    const verdicts = this.verdicts(from)
    let near: End | null = null
    return {
      scrolls: true,
      start: () => {
        if (this.portIsFull(from)) {
          this.refuse(from)
          return
        }
        ws.select([])
        ws.startDraft(from, this.at)
        ws.sound('unplug')
      },
      move: (p) => {
        if (!ws.draft) return
        near = this.bringPlug(p, ws.draft.id, 1, verdicts, from)
      },
      drop: (p) => {
        ws.ui.setState({ hint: null })
        if (!ws.draft) return
        if (near) {
          ws.finishDraft(near)
          return
        }
        const over = this.landing(p)
        if (over) {
          ws.endDraft()
          if (over.kind === 'port' && over.end.portId !== from.portId) ws.sound('refuse')
          return
        }
        ws.world.wake(ws.draft.id)
        ws.ui.setState({ menu: { kind: 'create', ...this.screen, at: p, from } })
      },
      click: () => ws.select([from.nodeId]),
      cancel: () => ws.endDraft(),
    }
  }

  private unplug(id: Id, which: 0 | 1): Drag {
    const { ws } = this
    const c = ws.doc.connections[id]
    const own = which === 0 ? c.from : c.to
    const other = which === 0 ? c.to : c.from
    const verdicts = this.verdicts(other, id)
    let near: End | null = null
    const back = () => {
      ws.heldPlug = null
      ws.scene.marks.raised = null
      ws.seatPlug(id, which)
    }
    ws.select([id])
    return {
      scrolls: true,
      start: () => {
        ws.heldPlug = { id, which }
        ws.scene.marks.raised = id
        ws.scene.marks.lit = ws.traced([id])
        ws.sound('unplug')
      },
      move: (p) => {
        near = this.bringPlug(p, id, which, verdicts, own)
      },
      drop: (p) => {
        ws.ui.setState({ hint: null })
        const home = endPoint(ws.doc, own)!
        const strayed = Math.hypot(home.x - p.x, home.y - p.y) * ws.view.zoom > SNAP_DISTANCE
        if (near && near.portId !== own.portId) {
          const to = near
          const flips = ws.store.transact('Reconnect', (d) => {
            const before = d.connections[id].from.portId
            reconnect(d, id, which === 0 ? 'from' : 'to', to)
            const now = d.connections[id]
            return which === 0 ? now.to.portId !== other.portId : now.from.portId !== before
          })
          ws.heldPlug = null
          ws.scene.marks.raised = null
          ws.seatPlug(id, flips ? (which === 0 ? 1 : 0) : which)
          ws.sound('seat')
          return
        }
        if (!near && strayed && !this.landing(p)) {
          ws.heldPlug = null
          ws.scene.marks.raised = null
          ws.store.transact('Disconnect', (d) => disconnect(d, [id]))
          return
        }
        if (!near && strayed) ws.sound('refuse')
        back()
      },
      click: () => ws.select([id]),
      cancel: back,
    }
  }

  private verdicts(from: End, ignoring?: Id): Map<Id, { end: End; reason: string | null }> {
    const { doc } = this.ws
    const out = new Map<Id, { end: End; reason: string | null }>()
    for (const n of Object.values(doc.nodes)) {
      for (const p of n.ports) {
        const end = { nodeId: n.id, portId: p.id }
        const v = canConnect(doc, from, end, ignoring)
        out.set(p.id, { end, reason: v.ok ? null : v.reason })
      }
    }
    return out
  }

  /** Moves a held plug, letting a port that accepts it draw it in. Returns that port. */
  private bringPlug(
    p: Point,
    id: Id,
    which: 0 | 1,
    verdicts: ReadonlyMap<Id, { end: End; reason: string | null }>,
    home: End,
  ): End | null {
    const { ws } = this
    const { view, doc } = ws
    const reach = SNAP_DISTANCE / view.zoom
    const marks: PortMark[] = []
    let best: { end: End; reason: string | null; at: Point & { dir: Point }; gap: number } | null =
      null
    for (const v of verdicts.values()) {
      const at = endPoint(doc, v.end)
      const port = findPort(doc, v.end)
      if (!at || !port) continue
      if (!v.reason) marks.push({ x: at.x, y: at.y, dir: port.dir, state: 'open' })
      const gap = Math.hypot(at.x - p.x, at.y - p.y)
      if (gap < reach && (!best || gap < best.gap)) best = { ...v, at, gap }
    }
    const isHome = best?.end.portId === home.portId
    if (best && (!best.reason || (isHome && ws.heldPlug))) {
      const pull = ws.settings.getState().magneticPorts ? magnet(p, best.at, view.zoom) : 0
      ws.world.setEnd(id, which, {
        x: p.x + (best.at.x - p.x) * pull,
        y: p.y + (best.at.y - p.y) * pull,
        dir: pull > 0.6 ? best.at.dir : null,
      })
      marks.push({ ...best.at, dir: findPort(doc, best.end)!.dir, state: 'target' })
      ws.scene.marks.ports = marks
      ws.ui.setState({ hint: null })
      return best.end
    }
    ws.scene.marks.ports = marks
    ws.world.setEnd(id, which, { ...p, dir: null })
    if (best?.reason && !isHome) this.hint(best.reason)
    else ws.ui.setState({ hint: null })
    return null
  }

  private portIsFull(end: End): boolean {
    const { doc } = this.ws
    const capacity = findPort(doc, end)?.capacity
    if (capacity === null || capacity === undefined) return false
    const used = Object.values(doc.connections).filter(
      (c) => c.from.portId === end.portId || c.to.portId === end.portId,
    )
    return used.length >= capacity
  }

  private refuse(end: End): void {
    const port = findPort(this.ws.doc, end)
    this.hint(`${port?.name || 'This port'} is full`)
    this.ws.sound('refuse')
  }

  private slideClip(connection: Id, clip: Id, extend: boolean): Drag {
    const { ws } = this
    if (extend) ws.toggle(clip)
    else ws.select([clip])
    const locked = ws.doc.connections[connection].cable.clips.find((k) => k.id === clip)?.locked
    return {
      scrolls: true,
      start: () => {
        if (locked) this.hint('Locked')
        ws.store.begin('Move clip')
      },
      move: (p) => {
        if (!locked) ws.store.preview((d) => moveClip(d, connection, clip, p))
      },
      drop: () => {
        ws.ui.setState({ hint: null })
        ws.store.commit()
      },
      click: () => {},
      cancel: () => ws.store.cancel(),
    }
  }

  private slideTie(bundle: Id, tie: Id, extend: boolean): Drag {
    const { ws } = this
    if (extend) ws.toggle(tie)
    else ws.select([tie])
    const locked = ws.doc.bundles[bundle].ties.find((t) => t.id === tie)?.locked
    return {
      scrolls: true,
      start: () => {
        if (locked) this.hint('Locked')
        ws.store.begin('Move tie')
      },
      move: (p) => {
        if (!locked) ws.store.preview((d) => moveTie(d, bundle, tie, p))
      },
      drop: () => {
        ws.ui.setState({ hint: null })
        ws.store.commit()
      },
      click: () => {},
      cancel: () => ws.store.cancel(),
    }
  }

  // Everything that isn't a drag

  private hover(t: Target | null): void {
    const { marks } = this.ws.scene
    const id = !t || t.kind === 'port' || t.kind === 'corner' ? null : t.id
    const ports: PortMark[] = []
    if (t?.kind === 'port') {
      const at = endPoint(this.ws.doc, t.end)
      const port = findPort(this.ws.doc, t.end)
      if (at && port) ports.push({ x: at.x, y: at.y, dir: port.dir, state: 'hover' })
    }
    this.cursor(t)
    const samePort = ports.length === marks.ports.length && ports[0]?.x === marks.ports[0]?.x
    if (marks.hovered === id && samePort && ports[0]?.y === marks.ports[0]?.y) return
    marks.hovered = id
    marks.ports = ports
    this.ws.loop.request()
  }

  private cursor(t: Target | null = null): void {
    const { style } = this.canvas
    if (this.drag) style.cursor = this.moved ? 'grabbing' : style.cursor
    else if (this.space) style.cursor = 'grab'
    else if (!t) style.cursor = 'default'
    else if (t.kind === 'port') style.cursor = 'crosshair'
    else if (t.kind === 'corner') style.cursor = 'nwse-resize'
    else style.cursor = 'grab'
  }

  private hint(text: string): void {
    this.ws.ui.setState({ hint: { ...this.screen, text } })
  }

  private double(e: MouseEvent): void {
    this.locate(e)
    const { ws } = this
    if (ws.ui.getState().proposal) return
    const t = this.target(this.at)
    if (!t) ws.addNodeHere(this.at)
    else if (t.kind === 'node' || t.kind === 'group') ws.ui.setState({ renaming: t.id })
    else if (t.kind === 'cable') this.clipCable(t.id, this.at)
    else if (t.kind === 'clip') {
      ws.store.transact('Remove clip', (d) => removeClip(d, t.connection, t.id))
      ws.sound('unplug')
    } else if (t.kind === 'tie') {
      ws.store.transact('Remove tie', (d) => removeTie(d, t.bundle, t.id))
      ws.sound('unplug')
    }
  }

  /** Pins a cable to the table where it is pointed at. */
  clipCable(id: Id, at: Point): void {
    const { ws } = this
    const hit = ws.world.nearestOn(id, at)
    const cable = ws.world.get(id)
    const c = ws.doc.connections[id]
    if (!hit || !cable || !c) return
    const own = new Set(c.cable.clips.map((k) => k.id))
    const index = cable.holds.filter((h) => own.has(h.id) && h.index < hit.at).length
    const clip = newId()
    ws.store.transact('Add clip', (d) => addClip(d, id, hit.point, index, clip))
    ws.select([clip])
    ws.sound('fasten')
  }

  private wheel(e: WheelEvent): void {
    e.preventDefault()
    this.locate(e)
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? this.ws.view.height : 1
    if (e.ctrlKey || e.metaKey) {
      const amount = Math.max(-120, Math.min(120, e.deltaY * unit))
      this.ws.moveView((v) => v.zoomAt(this.screen, Math.exp(-amount * 0.0028)))
    } else {
      const sideways = e.shiftKey && e.deltaX === 0
      const dx = (sideways ? e.deltaY : e.deltaX) * unit
      const dy = (sideways ? 0 : e.deltaY) * unit
      this.ws.moveView((v) => v.panBy(-dx, -dy))
    }
    this.at = this.ws.view.toWorld(this.screen)
    if (this.drag && this.moved && this.last) this.drag.move(this.at, this.last)
  }

  private menu(e: MouseEvent): void {
    e.preventDefault()
    this.locate(e)
    const { ws } = this
    if (this.drag || ws.ui.getState().proposal) return
    const t = this.target(this.at)
    const id = !t ? null : t.kind === 'port' ? t.end.nodeId : t.id
    if (!id) ws.select([])
    else if (!ws.selected.has(id)) ws.select([id])
    ws.ui.setState({ menu: { kind: 'context', x: e.clientX, y: e.clientY, at: this.at } })
  }
}

const inside = (p: Point, b: Bounds, margin: number) =>
  p.x >= b.x - margin &&
  p.x <= b.x + b.w + margin &&
  p.y >= b.y - margin &&
  p.y <= b.y + b.h + margin

function cableInside(ws: Workspace, id: Id, box: Bounds): boolean {
  const c = ws.world.get(id)
  if (!c) return false
  for (let i = 0; i < c.n; i++) if (!inside({ x: c.x[i], y: c.y[i] }, box, 0)) return false
  return true
}
