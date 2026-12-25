/**
 * Every edit to a document. Each function changes the draft it is given and leaves it valid:
 * nothing may point at a node, port, connection, group or bundle that no longer exists.
 */
import { DEFAULT_WIDTH, sizeFor } from './layout'
import { canConnect, orient } from './rules'
import type { Clip, Connection, Doc, End, Id, Node, NodeTemplate, Point, Port } from './types'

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
    settings: { grid: null, slack: 0.05, collide: false },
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

export function moveNodes(doc: Doc, ids: Iterable<Id>, dx: number, dy: number): void {
  if (dx === 0 && dy === 0) return
  for (const id of ids) {
    const node = doc.nodes[id]
    if (!node || node.locked) continue
    node.x += dx
    node.y += dy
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

export function addClip(doc: Doc, connectionId: Id, at: Point, index: number): Id | null {
  const c = doc.connections[connectionId]
  if (!c) return null
  const id = newId()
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

/** Runs cables side by side through shared ties. Leaves any bundle they were in before. */
export function bundle(
  doc: Doc,
  connectionIds: readonly Id[],
  ties: readonly (Point & { angle: number })[],
): Id | null {
  const members = [...new Set(connectionIds)].filter((id) => doc.connections[id])
  if (members.length < 2 || ties.length === 0) return null
  unbundle(doc, members)
  const id = newId()
  doc.bundles[id] = {
    id,
    name: '',
    ties: ties.map((t) => ({ id: newId(), x: t.x, y: t.y, angle: t.angle, locked: false })),
    members,
  }
  return id
}

export function addToBundle(doc: Doc, bundleId: Id, connectionId: Id): void {
  const b = doc.bundles[bundleId]
  if (!b || !doc.connections[connectionId] || b.members.includes(connectionId)) return
  unbundle(doc, [connectionId])
  // Taking it out of its old bundle never touches this one, since it was not a member.
  b.members.push(connectionId)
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

export function moveTie(
  doc: Doc,
  bundleId: Id,
  tieId: Id,
  to: Partial<Point & { angle: number }>,
): void {
  const tie = doc.bundles[bundleId]?.ties.find((t) => t.id === tieId)
  if (tie && !tie.locked) Object.assign(tie, to)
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

/** Copies nodes and the connections between them. Returns the new node ids. */
export function duplicate(doc: Doc, ids: readonly Id[], dx: number, dy: number): Id[] {
  const portIds = new Map<Id, Id>()
  const nodeIds = new Map<Id, Id>()
  for (const id of ids) {
    const source = doc.nodes[id]
    if (!source) continue
    const copy: Node = {
      ...source,
      id: newId(),
      x: source.x + dx,
      y: source.y + dy,
      locked: false,
      meta: { ...source.meta },
      ports: source.ports.map((p) => {
        const next = { ...p, id: newId() }
        portIds.set(p.id, next.id)
        return next
      }),
    }
    nodeIds.set(id, copy.id)
    doc.nodes[copy.id] = copy
  }
  const shift = <T extends Point>(p: T): T => ({ ...p, x: p.x + dx, y: p.y + dy })
  for (const id of [...doc.cableOrder]) {
    const c = doc.connections[id]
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
