import type { ElkExtendedEdge, ElkNode } from 'elkjs/lib/elk-api'
import { STUB } from '../cables/tuning'
import { endPoint, laneOrder, trunkTies } from '../document/holds'
import { type Bounds, boundsOf, portPoint } from '../document/layout'
import { newId } from '../document/ops'
import type { Doc, Id, Node, Point } from '../document/types'
import { shapeOf } from './measure'

/** Runs the layout engine on a graph. Injected, so it can live in a worker. */
export type Engine = (graph: ElkNode) => Promise<ElkNode>

export interface Arrangement {
  /** New positions of the nodes that move. */
  nodes: Map<Id, Point>
  /** Ways round other nodes, for cables that would otherwise run across them. */
  routes: Map<Id, Point[]>
}

/** Room left between nodes, and around the members of a group, px. */
const GAP = 28
const GROUP_PADDING = '[top=40,left=24,bottom=24,right=24]'

const options = {
  'elk.algorithm': 'layered',
  'elk.direction': 'RIGHT',
  'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
  'elk.edgeRouting': 'POLYLINE',
  'elk.spacing.nodeNode': '44',
  'elk.spacing.edgeNode': '26',
  'elk.spacing.edgeEdge': '14',
  'elk.spacing.componentComponent': '72',
  'elk.layered.spacing.nodeNodeBetweenLayers': '120',
  'elk.layered.spacing.edgeNodeBetweenLayers': '30',
  'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
  'elk.layered.thoroughness': '20',
  'elk.aspectRatio': '1.7',
  'elk.json.shapeCoords': 'ROOT',
  'elk.json.edgeCoords': 'ROOT',
}

/**
 * Works out a tidier arrangement. Locked nodes stay where they are, and so does everything
 * outside `only` when that is given.
 */
export async function arrange(
  doc: Doc,
  only: Iterable<Id> | null,
  engine: Engine,
): Promise<Arrangement> {
  const inside = new Set(only ?? Object.keys(doc.nodes))
  const nodes = Object.values(doc.nodes).filter((n) => inside.has(n.id))
  const moving = nodes.filter((n) => !n.locked)
  const still = Object.values(doc.nodes).filter((n) => !inside.has(n.id) || n.locked)
  if (moving.length === 0) return { nodes: new Map(), routes: new Map() }

  const { placed, routes } = read(await engine(toGraph(doc, nodes)))
  const offset = bestOffset(nodes, placed)
  const at = new Map<Id, Bounds>()
  for (const n of moving) {
    const p = placed.get(n.id)
    if (p) at.set(n.id, { x: p.x + offset.x, y: p.y + offset.y, w: n.w, h: n.h })
  }
  const pushed = separate(units(moving), at, still)

  // The engine drew its routes for the positions it chose. They only fit where those were kept.
  const kept = (id: Id) => at.has(id) && !pushed.has(id)
  const usable = new Map<Id, Point[]>()
  for (const c of Object.values(doc.connections)) {
    const route = routes.get(c.id)
    if (!route || !kept(c.from.nodeId) || !kept(c.to.nodeId)) continue
    usable.set(
      c.id,
      route.map((p) => ({ x: Math.round(p.x + offset.x), y: Math.round(p.y + offset.y) })),
    )
  }
  return {
    nodes: new Map([...at].map(([id, b]) => [id, { x: Math.round(b.x), y: Math.round(b.y) }])),
    routes: usable,
  }
}

/** Puts an arrangement into a document. Cables that change are laid afresh. */
export function applyArrangement(doc: Doc, { nodes, routes }: Arrangement): void {
  const moved = new Set<Id>()
  for (const [id, p] of nodes) {
    const node = doc.nodes[id]
    if (!node || node.locked || (node.x === p.x && node.y === p.y)) continue
    node.x = p.x
    node.y = p.y
    moved.add(id)
  }
  const relaid = new Set<Id>()
  for (const c of Object.values(doc.connections)) {
    if (!moved.has(c.from.nodeId) && !moved.has(c.to.nodeId)) continue
    relaid.add(c.id)
    c.cable.clips = c.cable.clips.filter((k) => k.locked)
    const from = endPoint(doc, c.from)
    const to = endPoint(doc, c.to)
    // A fresh cable hangs a little loose, which looks best but may take it behind a node. Then
    // the engine's way round is next, and pulling it straight comes last.
    c.cable.path = []
    if (c.cable.clips.length > 0 || !from || !to || !runsBehind(doc, c.id)) continue
    const out = (p: Point & { dir: Point }) => ({
      x: p.x + p.dir.x * STUB,
      y: p.y + p.dir.y * STUB,
    })
    for (const points of [routes.get(c.id) ?? [], []]) {
      const [start, end] = [from, to].map(({ x, y }) => ({ x, y }))
      c.cable.path = [start, out(from), ...points, out(to), end]
      if (!runsBehind(doc, c.id)) break
      c.cable.path = []
    }
  }
  for (const b of Object.values(doc.bundles)) {
    if (!b.members.some((id) => relaid.has(id)) || b.ties.some((t) => t.locked)) continue
    for (const id of b.members) doc.connections[id].cable.path = []
    // Shapes without the old ties, which are about to go.
    const free = { ...doc, bundles: {} }
    const ties = trunkTies(b.members.map((id) => shapeOf(free, id)))
    b.ties = ties.map((t) => ({ id: newId(), ...t, locked: false }))
    b.members = laneOrder(doc, b.members, ties[0].angle)
  }
}

/** Whether a cable passes behind a node it is not plugged into. */
export function runsBehind(doc: Doc, id: Id): boolean {
  const c = doc.connections[id]
  const line = shapeOf(doc, id)
  return Object.values(doc.nodes).some(
    (n) =>
      n.id !== c.from.nodeId &&
      n.id !== c.to.nodeId &&
      line.some((p) => p.x > n.x && p.x < n.x + n.w && p.y > n.y && p.y < n.y + n.h),
  )
}

function toGraph(doc: Doc, nodes: readonly Node[]): ElkNode {
  const included = new Set(nodes.map((n) => n.id))
  // Reading order, top to bottom, is the engine's starting point for what goes above what.
  const inOrder = [...nodes].sort((a, b) => a.y - b.y || a.x - b.x)
  const child = (n: Node): ElkNode => ({
    id: n.id,
    width: n.w,
    height: n.h,
    layoutOptions: { 'elk.portConstraints': 'FIXED_POS' },
    ports: n.ports.map((p) => {
      const at = portPoint(n, p)
      return { id: p.id, x: at.x - n.x, y: at.y - n.y, width: 0, height: 0 }
    }),
  })
  const groups = new Map<Id, ElkNode>()
  const children: ElkNode[] = []
  for (const n of inOrder) {
    if (!n.groupId) {
      children.push(child(n))
      continue
    }
    let g = groups.get(n.groupId)
    if (!g) {
      g = { id: n.groupId, children: [], layoutOptions: { 'elk.padding': GROUP_PADDING } }
      groups.set(n.groupId, g)
      children.push(g)
    }
    g.children!.push(child(n))
  }
  const edges: ElkExtendedEdge[] = Object.values(doc.connections)
    .filter((c) => included.has(c.from.nodeId) && included.has(c.to.nodeId))
    .map((c) => ({ id: c.id, sources: [c.from.portId], targets: [c.to.portId] }))
  return { id: 'table', layoutOptions: options, children, edges }
}

function read(graph: ElkNode) {
  const placed = new Map<Id, Point>()
  const routes = new Map<Id, Point[]>()
  const visit = (n: ElkNode) => {
    for (const c of n.children ?? []) {
      placed.set(c.id, { x: c.x ?? 0, y: c.y ?? 0 })
      visit(c)
    }
    for (const e of n.edges ?? []) {
      const bends = (e.sections ?? []).flatMap((s) => s.bendPoints ?? [])
      if (bends.length > 0) routes.set(e.id, bends)
    }
  }
  visit(graph)
  return { placed, routes }
}

/** How far to shift the result: onto the locked nodes if any, else to keep the middle in place. */
function bestOffset(nodes: readonly Node[], placed: ReadonlyMap<Id, Point>): Point {
  const locked = nodes.filter((n) => n.locked && placed.has(n.id))
  if (locked.length > 0) {
    const mean = (of: (n: Node) => number) => locked.reduce((s, n) => s + of(n), 0) / locked.length
    return {
      x: Math.round(mean((n) => n.x - placed.get(n.id)!.x)),
      y: Math.round(mean((n) => n.y - placed.get(n.id)!.y)),
    }
  }
  const before = boundsOf(nodes)!
  const after = boundsOf(nodes.map((n) => ({ ...n, ...placed.get(n.id) })))!
  return {
    x: Math.round(before.x + before.w / 2 - after.x - after.w / 2),
    y: Math.round(before.y + before.h / 2 - after.y - after.h / 2),
  }
}

/** Things that move as one: each group's members together, and every other node alone. */
function units(nodes: readonly Node[]): Id[][] {
  const groups = new Map<Id, Id[]>()
  for (const n of nodes) {
    const key = n.groupId ?? n.id
    const list = groups.get(key)
    if (list) list.push(n.id)
    else groups.set(key, [n.id])
  }
  return [...groups.values()]
}

/**
 * Pushes units off the nodes that stay, and off each other, by the shortest way out.
 * Changes `at` and returns the nodes that were pushed.
 */
function separate(all: Id[][], at: Map<Id, Bounds>, still: readonly Node[]): Set<Id> {
  const pushed = new Set<Id>()
  if (still.length === 0) return pushed
  const boxOf = (unit: Id[]) => {
    const inner = boundsOf(unit.map((id) => at.get(id)).filter((b) => b !== undefined))
    // A group's plate is larger than its members.
    const pad = unit.length > 1 ? 22 : 0
    return (
      inner && { x: inner.x - pad, y: inner.y - pad, w: inner.w + pad * 2, h: inner.h + pad * 2 }
    )
  }
  const settled: Bounds[] = [...still]
  // Placing units one by one, nearest to the fixed nodes first, means each only has to avoid
  // what is already down, so this always finishes.
  const middle = boundsOf(still)!
  const far = (b: Bounds) =>
    Math.hypot(b.x + b.w / 2 - middle.x - middle.w / 2, b.y + b.h / 2 - middle.y - middle.h / 2)
  const order = all
    .map((unit) => ({ unit, box: boxOf(unit) }))
    .filter((u): u is { unit: Id[]; box: Bounds } => u.box !== null)
    .sort((a, b) => far(a.box) - far(b.box))
  for (const { unit, box } of order) {
    const by = freeShift(box, settled)
    if (by.x !== 0 || by.y !== 0) {
      for (const id of unit) {
        const b = at.get(id)!
        b.x += by.x
        b.y += by.y
        pushed.add(id)
      }
    }
    settled.push({ ...box, x: box.x + by.x, y: box.y + by.y })
  }
  return pushed
}

/** The smallest straight move that takes a box clear of all the others. */
function freeShift(box: Bounds, others: readonly Bounds[]): Point {
  const hits = (dx: number, dy: number) =>
    others.find(
      (o) =>
        box.x + dx < o.x + o.w + GAP &&
        o.x < box.x + dx + box.w + GAP &&
        box.y + dy < o.y + o.h + GAP &&
        o.y < box.y + dy + box.h + GAP,
    )
  if (!hits(0, 0)) return { x: 0, y: 0 }
  // Slide each way, stepping past whatever is hit, and take the shortest slide.
  const slides = [
    { x: 1, y: 0 },
    { x: -1, y: 0 },
    { x: 0, y: 1 },
    { x: 0, y: -1 },
  ].map((way) => {
    let dx = 0
    let dy = 0
    for (let o = hits(dx, dy); o; o = hits(dx, dy)) {
      if (way.x > 0) dx = o.x + o.w + GAP - box.x
      else if (way.x < 0) dx = o.x - GAP - box.w - box.x
      else if (way.y > 0) dy = o.y + o.h + GAP - box.y
      else dy = o.y - GAP - box.h - box.y
    }
    return { x: dx, y: dy }
  })
  const length = (p: Point) => Math.abs(p.x) + Math.abs(p.y)
  return slides.reduce((a, b) => (length(b) < length(a) ? b : a))
}
