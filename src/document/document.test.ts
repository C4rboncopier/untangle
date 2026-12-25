import { describe, expect, test } from 'vitest'
import { findProblems } from './check'
import { portPoint, sizeFor } from './layout'
import {
  addClip,
  addNode,
  addPort,
  addTie,
  addToBundle,
  alignNodes,
  bundle,
  connect,
  createDoc,
  createNode,
  disconnect,
  distributeNodes,
  duplicate,
  groupNodes,
  moveNodes,
  reconnect,
  removeNodes,
  removePort,
  removeTie,
  reverseConnection,
  unbundle,
  ungroup,
} from './ops'
import { canConnect } from './rules'
import type { Doc, NodeTemplate, Port } from './types'

const port = (name: string, dir: Port['dir'], over: Partial<Port> = {}): Omit<Port, 'id'> => ({
  name,
  dir,
  side: dir === 'in' ? 'left' : 'right',
  type: '',
  capacity: null,
  ...over,
})
const box: NodeTemplate = {
  preset: 'generic',
  name: 'Box',
  icon: 'box',
  ports: [port('In', 'in'), port('Out', 'out')],
}

function docWith(count: number, template = box): { doc: Doc; ids: string[] } {
  const doc = createDoc('Test')
  const ids = Array.from({ length: count }, (_, i) =>
    addNode(doc, createNode(template, { x: i * 300, y: 0 })),
  )
  return { doc, ids }
}
const end = (doc: Doc, nodeId: string, i: number) => ({
  nodeId,
  portId: doc.nodes[nodeId].ports[i].id,
})
/** Connects output of a to input of b. */
const wire = (doc: Doc, a: string, b: string) =>
  connect(doc, end(doc, a, 1), end(doc, b, 0), 'orange')!

describe('nodes', () => {
  test('a new node is tall enough for its ports', () => {
    const node = createNode(
      { ...box, ports: Array.from({ length: 6 }, (_, i) => port(`P${i}`, 'in')) },
      { x: 0, y: 0 },
    )
    const last = portPoint(node, node.ports[5])
    expect(last.y).toBeLessThan(node.y + node.h)
    expect(node.h).toBe(sizeFor(node).h)
  })

  test('ports sit on the edge and point outwards', () => {
    const { doc, ids } = docWith(1)
    const n = doc.nodes[ids[0]]
    expect(portPoint(n, n.ports[0])).toMatchObject({ x: n.x, dir: { x: -1, y: 0 } })
    expect(portPoint(n, n.ports[1])).toMatchObject({ x: n.x + n.w, dir: { x: 1, y: 0 } })
  })

  test('locked nodes do not move', () => {
    const { doc, ids } = docWith(2)
    doc.nodes[ids[0]].locked = true
    moveNodes(doc, ids, 10, 20)
    expect(doc.nodes[ids[0]]).toMatchObject({ x: 0, y: 0 })
    expect(doc.nodes[ids[1]]).toMatchObject({ x: 310, y: 20 })
  })

  test('removing a node removes its connections and nothing else', () => {
    const { doc, ids } = docWith(3)
    wire(doc, ids[0], ids[1])
    const kept = wire(doc, ids[1], ids[2])
    removeNodes(doc, [ids[0]])
    expect(Object.keys(doc.nodes)).toEqual([ids[1], ids[2]])
    expect(Object.keys(doc.connections)).toEqual([kept])
    expect(doc.cableOrder).toEqual([kept])
  })

  test('duplicating copies the connections between copied nodes only', () => {
    const { doc, ids } = docWith(3)
    wire(doc, ids[0], ids[1])
    wire(doc, ids[1], ids[2])
    const copies = duplicate(doc, [ids[0], ids[1]], 40, 40)
    expect(copies).toHaveLength(2)
    expect(Object.keys(doc.connections)).toHaveLength(3)
    expect(doc.nodes[copies[0]].x).toBe(40)
    const portIds = Object.values(doc.nodes).flatMap((n) => n.ports.map((p) => p.id))
    expect(new Set(portIds).size).toBe(portIds.length)
  })

  test('removing a port removes the cables in it', () => {
    const { doc, ids } = docWith(2)
    wire(doc, ids[0], ids[1])
    removePort(doc, ids[0], doc.nodes[ids[0]].ports[1].id)
    expect(doc.connections).toEqual({})
  })

  test('adding ports grows the node when needed', () => {
    const { doc, ids } = docWith(1)
    const before = doc.nodes[ids[0]].h
    for (let i = 0; i < 6; i++) addPort(doc, ids[0], port(`More ${i}`, 'in'))
    expect(doc.nodes[ids[0]].h).toBeGreaterThan(before)
  })
})

describe('port rules', () => {
  const two = (a: Omit<Port, 'id'>, b: Omit<Port, 'id'>) => {
    const { doc } = docWith(0)
    const na = addNode(doc, createNode({ ...box, ports: [a] }, { x: 0, y: 0 }))
    const nb = addNode(doc, createNode({ ...box, ports: [b] }, { x: 300, y: 0 }))
    return { doc, a: end(doc, na, 0), b: end(doc, nb, 0) }
  }

  test('output to input works in either drag direction', () => {
    const { doc, a, b } = two(port('A', 'out'), port('B', 'in'))
    expect(canConnect(doc, a, b).ok).toBe(true)
    expect(canConnect(doc, b, a).ok).toBe(true)
    const id = connect(doc, b, a, 'orange')!
    expect(doc.connections[id].from).toEqual(a)
    expect(doc.connections[id].directed).toBe(true)
  })

  test('two inputs do not connect, and the reason says so', () => {
    const { doc, a, b } = two(port('A', 'in'), port('B', 'in'))
    const before = structuredClone(doc)
    expect(canConnect(doc, a, b)).toEqual({ ok: false, reason: 'Both ends are inputs' })
    expect(connect(doc, a, b, 'orange')).toBeNull()
    expect(doc).toEqual(before)
  })

  test('different types do not connect; an untyped port accepts anything', () => {
    const eth = port('A', 'both', { type: 'ethernet' })
    const { doc, a, b } = two(eth, port('B', 'both', { type: 'hdmi' }))
    expect(canConnect(doc, a, b)).toEqual({ ok: false, reason: 'ethernet does not fit hdmi' })
    const open = two(eth, port('B', 'both'))
    expect(canConnect(open.doc, open.a, open.b).ok).toBe(true)
  })

  test('a full port refuses another cable', () => {
    const { doc, a, b } = two(port('A', 'both', { capacity: 1 }), port('B', 'both'))
    connect(doc, a, b, 'orange')
    const third = addNode(doc, createNode({ ...box, ports: [port('C', 'both')] }, { x: 0, y: 300 }))
    expect(canConnect(doc, end(doc, third, 0), a)).toEqual({
      ok: false,
      reason: 'A takes only one cable',
    })
  })

  test('the same two ports connect once', () => {
    const { doc, a, b } = two(port('A', 'out'), port('B', 'in'))
    connect(doc, a, b, 'orange')
    expect(canConnect(doc, a, b)).toEqual({ ok: false, reason: 'Already connected' })
  })

  test('two either-way ports make an undirected connection', () => {
    const { doc, a, b } = two(port('A', 'both'), port('B', 'both'))
    expect(doc.connections[connect(doc, a, b, 'orange')!].directed).toBe(false)
  })

  test('moving an end checks the rules without counting the cable being moved', () => {
    const { doc, a, b } = two(port('A', 'out', { capacity: 1 }), port('B', 'in', { capacity: 1 }))
    const id = connect(doc, a, b, 'orange')!
    expect(canConnect(doc, a, b, id).ok).toBe(true)
    expect(reconnect(doc, id, 'to', a)).toBe(false)
    expect(doc.connections[id].to).toEqual(b)
  })
})

describe('arranging', () => {
  test('aligning moves nodes to a shared edge, following a locked one', () => {
    const { doc, ids } = docWith(3)
    doc.nodes[ids[1]].locked = true
    alignNodes(doc, ids, 'left')
    expect(ids.map((id) => doc.nodes[id].x)).toEqual([300, 300, 300])
  })

  test('distributing leaves equal gaps and keeps the outer two in place', () => {
    const { doc, ids } = docWith(3)
    doc.nodes[ids[1]].x = 210
    distributeNodes(doc, ids, 'x')
    expect(ids.map((id) => doc.nodes[id].x)).toEqual([0, 300, 600])
  })

  test('only a connection between either-way ports can be turned round', () => {
    const { doc, ids } = docWith(2)
    const c = wire(doc, ids[0], ids[1])
    expect(reverseConnection(doc, c)).toBe(false)
    for (const id of ids) for (const p of doc.nodes[id].ports) p.dir = 'both'
    expect(reverseConnection(doc, c)).toBe(true)
    expect(doc.connections[c].from.nodeId).toBe(ids[1])
  })

  test('nodes can be copied in from another document', () => {
    const { doc: source, ids } = docWith(2)
    wire(source, ids[0], ids[1])
    groupNodes(source, ids, 'Pair')
    const doc = createDoc('Other')
    duplicate(doc, ids, 0, 0, source)
    expect(Object.keys(doc.nodes)).toHaveLength(2)
    expect(Object.keys(doc.connections)).toHaveLength(1)
    expect(findProblems(doc)).toEqual([])
  })
})

describe('moving both ends of a cable', () => {
  const at = { x: 40, y: 60 }
  const setup = () => {
    const { doc, ids } = docWith(4)
    const cables = [wire(doc, ids[0], ids[1]), wire(doc, ids[2], ids[3])]
    bundle(doc, cables, [{ x: 100, y: 100, angle: 0 }])
    addClip(doc, cables[0], at, 0)
    const { cable } = doc.connections[cables[0]]
    cable.path = [{ x: 0, y: 0 }, at, { x: 90, y: 0 }]
    return { doc, ids, cable, tie: Object.values(doc.bundles)[0].ties[0] }
  }

  test('takes its shape and clips along', () => {
    const { doc, ids, cable } = setup()
    moveNodes(doc, [ids[0], ids[1]], 10, -5)
    expect(cable.path[1]).toEqual({ x: 50, y: 55 })
    expect(cable.clips[0]).toMatchObject({ x: 50, y: 55 })
  })

  test('takes a tie along only when every cable in it moves', () => {
    const { doc, ids, tie } = setup()
    moveNodes(doc, [ids[0], ids[1]], 10, 0)
    expect(tie.x).toBe(100)
    moveNodes(doc, ids, 10, 0)
    expect(tie.x).toBe(110)
  })

  test('moving one end leaves shape and clips alone', () => {
    const { doc, ids, cable } = setup()
    moveNodes(doc, [ids[0]], 10, 0)
    expect(cable.path[1]).toEqual(at)
    expect(cable.clips[0]).toMatchObject(at)
  })

  test('a locked clip or node stays, so the cable is not carried', () => {
    const { doc, ids, cable } = setup()
    cable.clips[0].locked = true
    moveNodes(doc, [ids[0], ids[1]], 10, 0)
    expect(cable.clips[0]).toMatchObject(at)
    expect(cable.path[1]).toEqual(at)
    cable.clips[0].locked = false
    doc.nodes[ids[1]].locked = true
    moveNodes(doc, [ids[0], ids[1]], 10, 0)
    expect(cable.clips[0]).toMatchObject(at)
  })
})

describe('bundles, clips and groups', () => {
  const tie = { x: 100, y: 100, angle: 0 }

  test('bundling keeps every connection separate', () => {
    const { doc, ids } = docWith(4)
    const a = wire(doc, ids[0], ids[1])
    const b = wire(doc, ids[2], ids[3])
    const before = structuredClone(doc.connections)
    const id = bundle(doc, [a, b], [tie])!
    expect(doc.bundles[id].members).toEqual([a, b])
    expect(doc.connections).toEqual(before)
  })

  test('bundled cables are laid afresh, but keep their clips', () => {
    const { doc, ids } = docWith(4)
    const cables = [wire(doc, ids[0], ids[1]), wire(doc, ids[2], ids[3])]
    const { cable } = doc.connections[cables[0]]
    cable.path = [
      { x: 0, y: 0 },
      { x: 50, y: 90 },
    ]
    addClip(doc, cables[0], { x: 20, y: 20 }, 0)
    bundle(doc, cables, [tie])
    expect(cable.path).toEqual([])
    expect(cable.clips).toHaveLength(1)
  })

  test('a cable belongs to one bundle at a time', () => {
    const { doc, ids } = docWith(6)
    const a = wire(doc, ids[0], ids[1])
    const b = wire(doc, ids[2], ids[3])
    const c = wire(doc, ids[4], ids[5])
    const first = bundle(doc, [a, b, c], [tie])!
    const second = bundle(doc, [a, b], [tie])!
    expect(doc.bundles[first]).toBeUndefined()
    expect(doc.bundles[second].members).toEqual([a, b])
  })

  test('cables can join a bundle, and leave the one they were in', () => {
    const { doc, ids } = docWith(10)
    const [a, b, c, d, e] = [0, 2, 4, 6, 8].map((i) => wire(doc, ids[i], ids[i + 1]))
    const first = bundle(doc, [a, b], [tie])!
    const second = bundle(doc, [c, d], [tie])!
    for (const id of [a, d, e]) doc.connections[id].cable.path = [{ x: 0, y: 0 }]
    addToBundle(doc, first, [a, d, e])
    expect(doc.bundles[first].members).toEqual([a, b, d, e])
    expect(doc.bundles[second]).toBeUndefined()
    // Only the newcomers are laid afresh.
    expect(doc.connections[a].cable.path).toHaveLength(1)
    expect(doc.connections[d].cable.path).toEqual([])
    expect(doc.connections[e].cable.path).toEqual([])
  })

  test('a bundle disappears when fewer than two cables are left', () => {
    const { doc, ids } = docWith(4)
    const a = wire(doc, ids[0], ids[1])
    const b = wire(doc, ids[2], ids[3])
    bundle(doc, [a, b], [tie])
    disconnect(doc, [a])
    expect(doc.bundles).toEqual({})
    expect(doc.connections[b]).toBeDefined()
  })

  test('taking one cable out leaves the rest bundled', () => {
    const { doc, ids } = docWith(6)
    const all = [0, 2, 4].map((i) => wire(doc, ids[i], ids[i + 1]))
    const id = bundle(doc, all, [tie])!
    unbundle(doc, [all[1]])
    expect(doc.bundles[id].members).toEqual([all[0], all[2]])
  })

  test('a new tie joins the trunk where it fits, and ties turn to follow it', () => {
    const { doc, ids } = docWith(4)
    const pair = [wire(doc, ids[0], ids[1]), wire(doc, ids[2], ids[3])]
    const id = bundle(doc, pair, [
      { x: 0, y: 0, angle: 0 },
      { x: 100, y: 100, angle: 0 },
    ])!
    addTie(doc, id, { x: 100, y: 0 })
    expect(doc.bundles[id].ties.map((t) => [t.x, t.y])).toEqual([
      [0, 0],
      [100, 0],
      [100, 100],
    ])
    expect(doc.bundles[id].ties[1].angle).toBeCloseTo(Math.PI / 4)
  })

  test('removing the last tie releases the bundle and keeps the cables', () => {
    const { doc, ids } = docWith(4)
    const pair = [wire(doc, ids[0], ids[1]), wire(doc, ids[2], ids[3])]
    const id = bundle(doc, pair, [tie])!
    removeTie(doc, id, doc.bundles[id].ties[0].id)
    expect(doc.bundles).toEqual({})
    expect(Object.keys(doc.connections)).toEqual(pair)
  })

  test('clips stay ordered along the cable', () => {
    const { doc, ids } = docWith(2)
    const c = wire(doc, ids[0], ids[1])
    addClip(doc, c, { x: 250, y: 0 }, 0)
    addClip(doc, c, { x: 200, y: 0 }, 0)
    expect(doc.connections[c].cable.clips.map((k) => k.x)).toEqual([200, 250])
  })

  test('a group disappears with its last member', () => {
    const { doc, ids } = docWith(2)
    const g = groupNodes(doc, ids, 'Pair')!
    expect(doc.nodes[ids[0]].groupId).toBe(g)
    removeNodes(doc, [ids[0]])
    expect(doc.groups[g]).toBeDefined()
    removeNodes(doc, [ids[1]])
    expect(doc.groups).toEqual({})
  })

  test('ungrouping keeps the nodes', () => {
    const { doc, ids } = docWith(2)
    ungroup(doc, groupNodes(doc, ids, 'Pair')!)
    expect(Object.keys(doc.nodes)).toHaveLength(2)
    expect(doc.nodes[ids[0]].groupId).toBeNull()
    expect(doc.groups).toEqual({})
  })
})
