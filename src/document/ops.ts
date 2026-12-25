/**
 * Every edit to a document. Each function changes the draft it is given and leaves it valid:
 * nothing may point at a node, port, connection, group or bundle that no longer exists.
 */
import { DEFAULT_WIDTH, sizeFor } from './layout'
import { canConnect, orient, roomFor } from './rules'
import type {
  Bundle,
  Clip,
  Connection,
  Doc,
  End,
  Id,
  Node,
  NodeTemplate,
  Point,
  Port,
} from './types'

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789'

export function newId(): Id {
  const bytes = crypto.getRandomValues(new Uint8Array(12))
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('')
}

export function createDoc(name: string): Doc {
  const now = new Date().toISOString()
  return {
    schema: 1,
    id: newId(),
    name,
    createdAt: now,
    updatedAt: now,
    nodes: {},
    connections: {},
    groups: {},
    bundles: {},
    cableOrder: [],
    settings: { grid: null, slack: 0.05 },
    viewport: { x: 0, y: 0, zoom: 1 },
  }
}

export function createNode(template: NodeTemplate, at: Point): Node {
  const ports = template.ports.map((p) => ({ ...p, id: newId() }))
  const least = sizeFor({ ports })
  return {
    id: newId(),
    preset: template.preset,
    name: template.name,
    description: '',
    x: at.x,
    y: at.y,
    w: Math.max(DEFAULT_WIDTH, least.w),
    h: least.h,
    color: template.color ?? '',
    icon: template.icon,
    locked: false,
    groupId: null,
    ports,
    meta: {},
  }
}

export function addNode(doc: Doc, node: Node): Id {
  doc.nodes[node.id] = node
  return node.id
}

/** Moves nodes. A cable whose two ends both move goes along whole, with its shape and clips. */
export function moveNodes(doc: Doc, ids: Iterable<Id>, dx: number, dy: number): void {
  if (dx === 0 && dy === 0) return
  const moved = new Set([...ids].filter((id) => doc.nodes[id] && !doc.nodes[id].locked))
  const shift = (p: Point) => {
    p.x += dx
    p.y += dy
  }
  for (const id of moved) shift(doc.nodes[id])
  if (moved.size === 0) return

  const carried = new Set<Id>()
  for (const c of Object.values(doc.connections)) {
    if (!moved.has(c.from.nodeId) || !moved.has(c.to.nodeId)) continue
    if (c.cable.clips.some((k) => k.locked)) continue
    carried.add(c.id)
    c.cable.path.forEach(shift)
    c.cable.clips.forEach(shift)
  }
  for (const b of Object.values(doc.bundles)) {
    if (!b.members.every((id) => carried.has(id))) continue
    for (const t of b.ties) if (!t.locked) shift(t)
  }
}

type NodeFields = 'name' | 'description' | 'color' | 'icon' | 'locked' | 'w' | 'h' | 'meta'

export function updateNode(doc: Doc, id: Id, fields: Partial<Pick<Node, NodeFields>>): void {
  const node = doc.nodes[id]
  if (!node) return
  Object.assign(node, fields)
  fitNode(node)
}

/** Grows a node that has become too small for its ports. */
function fitNode(node: Node): void {
  const least = sizeFor(node)
  node.w = Math.max(node.w, least.w)
  node.h = Math.max(node.h, least.h)
}

export function removeNodes(doc: Doc, ids: Iterable<Id>): void {
  const gone = new Set(ids)
  const cut = Object.values(doc.connections)
    .filter((c) => gone.has(c.from.nodeId) || gone.has(c.to.nodeId))
    .map((c) => c.id)
  disconnect(doc, cut)
  for (const id of gone) delete doc.nodes[id]
  dropEmptyGroups(doc)
}

export function addPort(doc: Doc, nodeId: Id, port: Omit<Port, 'id'>): Id | null {
  const node = doc.nodes[nodeId]
  if (!node) return null
  const id = newId()
  node.ports.push({ ...port, id })
  fitNode(node)
  return id
}

/** Changes a port. Cables that no longer fit it are unplugged; their ids are returned. */
export function updatePort(
  doc: Doc,
  nodeId: Id,
  portId: Id,
  fields: Partial<Omit<Port, 'id'>>,
): Id[] {
  const node = doc.nodes[nodeId]
  const port = node?.ports.find((p) => p.id === portId)
  if (!node || !port) return []
  Object.assign(port, fields)
  fitNode(node)
  const misfits: Id[] = []
  for (const c of Object.values(doc.connections)) {
    if (c.from.portId !== portId && c.to.portId !== portId) continue
    if (canConnect(doc, c.from, c.to, c.id).ok) Object.assign(c, orient(doc, c.from, c.to))
    else misfits.push(c.id)
  }
  // Over capacity, every cable in the port looks like a misfit. Keep as many as still fit.
  const room = port.capacity
  const fits = (id: Id) => {
    const c = doc.connections[id]
    const { capacity } = port
    port.capacity = null
    const ok = canConnect(doc, c.from, c.to, id).ok
    port.capacity = capacity
    return ok
  }
  const kept = room === null ? [] : misfits.filter(fits).slice(0, room)
  const cut = misfits.filter((id) => !kept.includes(id))
  disconnect(doc, cut)
  return cut
}

export function removePort(doc: Doc, nodeId: Id, portId: Id): void {
  const node = doc.nodes[nodeId]
  if (!node) return
  const cut = Object.values(doc.connections)
    .filter((c) => c.from.portId === portId || c.to.portId === portId)
    .map((c) => c.id)
  disconnect(doc, cut)
  node.ports = node.ports.filter((p) => p.id !== portId)
}

/** Joins two ports. Returns null, having changed nothing, when the rules forbid it. */
export function connect(
  doc: Doc,
  a: End,
  b: End,
  color: string,
  path: Point[] = [],
  id: Id = newId(),
): Id | null {
  if (!canConnect(doc, a, b).ok) return null
  const { from, to, directed } = orient(doc, a, b)
  doc.connections[id] = {
    id,
    from: { ...from },
    to: { ...to },
    directed,
    label: '',
    color,
    category: '',
    cable: { path, slack: null, clips: [] },
    meta: {},
  }
  doc.cableOrder.push(id)
  return id
}

/** Moves one end of a cable to another port. Returns false, changing nothing, if not allowed. */
export function reconnect(doc: Doc, id: Id, which: 'from' | 'to', end: End): boolean {
  const c = doc.connections[id]
  if (!c) return false
  const other = which === 'from' ? c.to : c.from
  if (!canConnect(doc, end, other, id).ok) return false
  const next = which === 'from' ? orient(doc, end, other) : orient(doc, other, end)
  const flipped = next.from.portId === (which === 'from' ? other.portId : end.portId)
  c.from = { ...next.from }
  c.to = { ...next.to }
  c.directed = next.directed
  c.cable.path = []
  if (flipped) c.cable.clips.reverse()
  return true
}

type ConnectionFields = 'label' | 'color' | 'category' | 'directed' | 'meta'

export function updateConnection(
  doc: Doc,
  id: Id,
  fields: Partial<Pick<Connection, ConnectionFields>>,
): void {
  const c = doc.connections[id]
  if (c) Object.assign(c, fields)
}

export function disconnect(doc: Doc, ids: Iterable<Id>): void {
  const gone = new Set(ids)
  if (gone.size === 0) return
  unbundle(doc, gone)
  for (const id of gone) delete doc.connections[id]
  doc.cableOrder = doc.cableOrder.filter((id) => !gone.has(id))
}

/** Puts a cable on top of the others where they cross. */
export function raiseCable(doc: Doc, id: Id): void {
  if (!doc.connections[id] || doc.cableOrder.at(-1) === id) return
  doc.cableOrder = [...doc.cableOrder.filter((other) => other !== id), id]
}

export function addClip(
  doc: Doc,
  connectionId: Id,
  at: Point,
  index: number,
  id: Id = newId(),
): Id | null {
  const c = doc.connections[connectionId]
  if (!c) return null
  c.cable.clips.splice(index, 0, { id, x: at.x, y: at.y, locked: false })
  return id
}

export function moveClip(doc: Doc, connectionId: Id, clipId: Id, to: Point): void {
  const clip = doc.connections[connectionId]?.cable.clips.find((k) => k.id === clipId)
  if (clip && !clip.locked) Object.assign(clip, { x: to.x, y: to.y })
}

export function setClipLocked(doc: Doc, connectionId: Id, clipId: Id, locked: boolean): void {
  const clip = doc.connections[connectionId]?.cable.clips.find((k) => k.id === clipId)
  if (clip) clip.locked = locked
}

export function removeClip(doc: Doc, connectionId: Id, clipId: Id): void {
  const cable = doc.connections[connectionId]?.cable
  if (cable) cable.clips = cable.clips.filter((k) => k.id !== clipId)
}

/** Removes a cable's clips and saved shape, so it lies as if freshly connected. */
export function resetCable(doc: Doc, connectionId: Id): void {
  const cable = doc.connections[connectionId]?.cable
  if (!cable) return
  cable.clips = []
  cable.path = []
}

/**
 * Runs cables side by side through shared ties. Leaves any bundle they were in before.
 * Saved shapes are dropped, so each cable is laid afresh through the ties.
 */
export function bundle(
  doc: Doc,
  connectionIds: readonly Id[],
  ties: readonly (Point & { angle: number })[],
): Id | null {
  const members = [...new Set(connectionIds)].filter((id) => doc.connections[id])
  if (members.length < 2 || ties.length === 0) return null
  unbundle(doc, members)
  for (const c of members) doc.connections[c].cable.path = []
  const id = newId()
  doc.bundles[id] = {
    id,
    name: '',
    ties: ties.map((t) => ({ id: newId(), x: t.x, y: t.y, angle: t.angle, locked: false })),
    members,
  }
  return id
}

/** Adds cables to a bundle, taking them out of any other. Only the new ones are laid afresh. */
export function addToBundle(doc: Doc, bundleId: Id, connectionIds: Iterable<Id>): void {
  const b = doc.bundles[bundleId]
  if (!b) return
  const joining = [...new Set(connectionIds)].filter(
    (id) => doc.connections[id] && !b.members.includes(id),
  )
  unbundle(doc, joining)
  for (const id of joining) doc.connections[id].cable.path = []
  b.members.push(...joining)
}

/** Takes cables out of their bundles. A bundle left with fewer than two is dissolved. */
export function unbundle(doc: Doc, connectionIds: Iterable<Id>): void {
  const gone = new Set(connectionIds)
  for (const b of Object.values(doc.bundles)) {
    if (!b.members.some((id) => gone.has(id))) continue
    const left = b.members.filter((id) => !gone.has(id))
    if (left.length < 2) delete doc.bundles[b.id]
    else b.members = left
  }
}

export function removeBundle(doc: Doc, id: Id): void {
  delete doc.bundles[id]
}

export function moveTie(doc: Doc, bundleId: Id, tieId: Id, to: Point): void {
  const b = doc.bundles[bundleId]
  const tie = b?.ties.find((t) => t.id === tieId)
  if (!tie || tie.locked) return
  tie.x = to.x
  tie.y = to.y
  turnTies(b)
}

/** Adds a tie to a bundle at the place along it that keeps the trunk shortest. */
export function addTie(doc: Doc, bundleId: Id, at: Point, id: Id = newId()): Id | null {
  const b = doc.bundles[bundleId]
  if (!b) return null
  const gap = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y)
  let best = 0
  let least = Number.POSITIVE_INFINITY
  for (let i = 0; i <= b.ties.length; i++) {
    const before = b.ties[i - 1]
    const after = b.ties[i]
    const added =
      (before ? gap(before, at) : 0) +
      (after ? gap(at, after) : 0) -
      (before && after ? gap(before, after) : 0)
    if (added < least) {
      least = added
      best = i
    }
  }
  b.ties.splice(best, 0, { id, x: at.x, y: at.y, angle: b.ties[0].angle, locked: false })
  turnTies(b)
  return id
}

/** Removes a tie. A bundle needs at least one, so removing the last dissolves it. */
export function removeTie(doc: Doc, bundleId: Id, tieId: Id): void {
  const b = doc.bundles[bundleId]
  if (!b) return
  b.ties = b.ties.filter((t) => t.id !== tieId)
  if (b.ties.length === 0) delete doc.bundles[bundleId]
  else turnTies(b)
}

export function setTieLocked(doc: Doc, bundleId: Id, tieId: Id, locked: boolean): void {
  const tie = doc.bundles[bundleId]?.ties.find((t) => t.id === tieId)
  if (tie) tie.locked = locked
}

/** Turns each tie across the run of the bundle. A lone tie keeps its angle. */
function turnTies(b: Bundle): void {
  const { ties } = b
  if (ties.length < 2) return
  ties.forEach((t, i) => {
    const before = ties[Math.max(0, i - 1)]
    const after = ties[Math.min(ties.length - 1, i + 1)]
    t.angle = Math.atan2(after.y - before.y, after.x - before.x)
  })
}

export function bundleOf(doc: Doc, connectionId: Id) {
  return Object.values(doc.bundles).find((b) => b.members.includes(connectionId))
}

export function groupNodes(doc: Doc, ids: readonly Id[], name: string): Id | null {
  const members = ids.filter((id) => doc.nodes[id])
  if (members.length === 0) return null
  const id = newId()
  doc.groups[id] = { id, name, color: '' }
  for (const m of members) doc.nodes[m].groupId = id
  dropEmptyGroups(doc)
  return id
}

export function ungroup(doc: Doc, groupId: Id): void {
  for (const n of Object.values(doc.nodes)) if (n.groupId === groupId) n.groupId = null
  delete doc.groups[groupId]
}

/** Takes nodes out of their groups. A group left empty goes too. */
export function leaveGroup(doc: Doc, ids: Iterable<Id>): void {
  for (const id of ids) if (doc.nodes[id]) doc.nodes[id].groupId = null
  dropEmptyGroups(doc)
}

export function renameGroup(doc: Doc, groupId: Id, name: string): void {
  if (doc.groups[groupId]) doc.groups[groupId].name = name
}

export function membersOf(doc: Doc, groupId: Id): Node[] {
  return Object.values(doc.nodes).filter((n) => n.groupId === groupId)
}

function dropEmptyGroups(doc: Doc): void {
  const used = new Set(Object.values(doc.nodes).map((n) => n.groupId))
  for (const id of Object.keys(doc.groups)) if (!used.has(id)) delete doc.groups[id]
}

/**
 * Copies nodes and the connections between them, by default from the same document. Returns the
 * new node ids, or none if there is no room for them.
 */
export function duplicate(
  doc: Doc,
  ids: readonly Id[],
  dx: number,
  dy: number,
  source: Doc = doc,
): Id[] {
  const chosen = new Set(ids)
  const inner = source.cableOrder.filter((id) => {
    const c = source.connections[id]
    return chosen.has(c.from.nodeId) && chosen.has(c.to.nodeId)
  })
  if (!roomFor(doc, chosen.size, inner.length).ok) return []
  const portIds = new Map<Id, Id>()
  const nodeIds = new Map<Id, Id>()
  for (const id of ids) {
    const node = source.nodes[id]
    if (!node) continue
    const copy: Node = {
      ...node,
      id: newId(),
      x: node.x + dx,
      y: node.y + dy,
      locked: false,
      groupId: node.groupId && doc.groups[node.groupId] ? node.groupId : null,
      meta: { ...node.meta },
      ports: node.ports.map((p) => {
        const next = { ...p, id: newId() }
        portIds.set(p.id, next.id)
        return next
      }),
    }
    nodeIds.set(id, copy.id)
    doc.nodes[copy.id] = copy
  }
  const shift = <T extends Point>(p: T): T => ({ ...p, x: p.x + dx, y: p.y + dy })
  for (const id of inner) {
    const c = source.connections[id]
    const from = nodeIds.get(c.from.nodeId)
    const to = nodeIds.get(c.to.nodeId)
    if (!from || !to) continue
    const copy: Connection = {
      ...c,
      id: newId(),
      from: { nodeId: from, portId: portIds.get(c.from.portId)! },
      to: { nodeId: to, portId: portIds.get(c.to.portId)! },
      meta: { ...c.meta },
      cable: {
        ...c.cable,
        path: c.cable.path.map(shift),
        clips: c.cable.clips.map((k): Clip => ({ ...shift(k), id: newId() })),
      },
    }
    doc.connections[copy.id] = copy
    doc.cableOrder.push(copy.id)
  }
  return [...nodeIds.values()]
}

export type Edge = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom'

/** Lines nodes up on a shared edge or center. Locked nodes stay and are lined up to. */
export function alignNodes(doc: Doc, ids: readonly Id[], edge: Edge): void {
  const nodes = ids.map((id) => doc.nodes[id]).filter((n) => n !== undefined)
  if (nodes.length < 2) return
  const across = edge === 'left' || edge === 'center' || edge === 'right'
  const share =
    edge === 'left' || edge === 'top' ? 0 : edge === 'right' || edge === 'bottom' ? 1 : 0.5
  const start = (n: Node) => (across ? n.x : n.y)
  const size = (n: Node) => (across ? n.w : n.h)
  const fixed = nodes.filter((n) => n.locked)
  const guide = fixed.length > 0 ? fixed : nodes
  const low = Math.min(...guide.map(start))
  const high = Math.max(...guide.map((n) => start(n) + size(n)))
  const line = low + (high - low) * share
  for (const n of nodes) {
    if (n.locked) continue
    const to = Math.round(line - size(n) * share)
    if (across) n.x = to
    else n.y = to
  }
}

/** Spaces nodes evenly between the outermost two. */
export function distributeNodes(doc: Doc, ids: readonly Id[], axis: 'x' | 'y'): void {
  const size = axis === 'x' ? 'w' : 'h'
  const nodes = ids
    .map((id) => doc.nodes[id])
    .filter((n) => n !== undefined)
    .sort((a, b) => a[axis] - b[axis])
  if (nodes.length < 3) return
  const last = nodes[nodes.length - 1]
  const room = last[axis] + last[size] - nodes[0][axis]
  const gap = (room - nodes.reduce((s, n) => s + n[size], 0)) / (nodes.length - 1)
  let at = nodes[0][axis]
  for (const n of nodes) {
    if (!n.locked) n[axis] = Math.round(at)
    at += n[size] + gap
  }
}

/** Turns a connection round, so it runs the other way. Only for ports that allow both. */
export function reverseConnection(doc: Doc, id: Id): boolean {
  const c = doc.connections[id]
  if (!c || orient(doc, c.to, c.from).from.portId !== c.to.portId) return false
  const { from, to } = c
  c.from = { ...to }
  c.to = { ...from }
  c.cable.path.reverse()
  c.cable.clips.reverse()
  return true
}
