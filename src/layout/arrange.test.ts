import ELK from 'elkjs/lib/elk.bundled.js'
import { expect, test } from 'vitest'
import { findProblems } from '../document/check'
import {
  addClip,
  addNode,
  bundle,
  connect,
  createDoc,
  createNode,
  groupNodes,
} from '../document/ops'
import type { Doc, Id } from '../document/types'
import { genericNode } from '../presets/nodes'
import { applyArrangement, arrange, runsBehind } from './arrange'
import { measure } from './measure'

const elk = new ELK()
const run = (graph: Parameters<typeof elk.layout>[0]) => elk.layout(graph)

/** Nodes scattered so that their chain and side branches make a mess. */
function tangle(count = 12) {
  const doc = createDoc('Tangle')
  const ids = Array.from({ length: count }, (_, i) => {
    const n = createNode(genericNode, { x: ((i * 7) % 5) * 260, y: ((i * 11) % 4) * 150 })
    return addNode(doc, { ...n, name: `N${i}` })
  })
  const wire = (a: Id, b: Id) =>
    connect(
      doc,
      { nodeId: a, portId: doc.nodes[a].ports[1].id },
      { nodeId: b, portId: doc.nodes[b].ports[0].id },
      'orange',
    )!
  for (let i = 1; i < count; i++) wire(ids[Math.floor((i - 1) / 2)], ids[i])
  return { doc, ids, wire }
}

function overlaps(doc: Doc): string[] {
  const all = Object.values(doc.nodes)
  return all.flatMap((a, i) =>
    all
      .slice(i + 1)
      .filter((b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h)
      .map((b) => `${a.name} over ${b.name}`),
  )
}

async function untangle(doc: Doc, only?: Id[]) {
  const after = structuredClone(doc)
  applyArrangement(after, await arrange(doc, only ?? null, run))
  expect(findProblems(after)).toEqual([])
  return after
}

test('a tangle gets fewer crossings, and nothing overlaps', async () => {
  const { doc } = tangle()
  const before = measure(doc)
  const after = await untangle(doc)
  expect(before.crossings).toBeGreaterThan(5)
  expect(measure(after).crossings).toBe(0)
  expect(overlaps(after)).toEqual([])
})

test('the middle of the diagram stays where it was', async () => {
  const { doc } = tangle()
  const after = await untangle(doc)
  const center = (d: Doc) => {
    const xs = Object.values(d.nodes).flatMap((n) => [n.x, n.x + n.w])
    return (Math.min(...xs) + Math.max(...xs)) / 2
  }
  expect(Math.abs(center(after) - center(doc))).toBeLessThan(2)
})

test('locked nodes do not move, and nothing is put on top of them', async () => {
  const { doc, ids } = tangle()
  for (const i of [0, 5, 9]) doc.nodes[ids[i]].locked = true
  const after = await untangle(doc)
  for (const i of [0, 5, 9]) {
    const { x, y } = doc.nodes[ids[i]]
    expect(after.nodes[ids[i]]).toMatchObject({ x, y })
  }
  expect(overlaps(after)).toEqual([])
})

test('with some nodes chosen, only those move', async () => {
  const { doc, ids } = tangle()
  const chosen = ids.slice(0, 5)
  const after = await untangle(doc, chosen)
  for (const id of ids.slice(5)) expect(after.nodes[id]).toEqual(doc.nodes[id])
  expect(overlaps(after)).toEqual([])
})

test('members of a group stay together, clear of everything else', async () => {
  const { doc, ids } = tangle()
  const members = [ids[3], ids[4], ids[10]]
  const group = groupNodes(doc, members, 'Together')!
  const after = await untangle(doc)
  const inside = members.map((id) => after.nodes[id])
  const box = {
    left: Math.min(...inside.map((n) => n.x)),
    right: Math.max(...inside.map((n) => n.x + n.w)),
    top: Math.min(...inside.map((n) => n.y)),
    bottom: Math.max(...inside.map((n) => n.y + n.h)),
  }
  for (const n of Object.values(after.nodes)) {
    if (n.groupId === group) continue
    const apart =
      n.x >= box.right || n.x + n.w <= box.left || n.y >= box.bottom || n.y + n.h <= box.top
    expect(apart, `${n.name} is inside the group`).toBe(true)
  }
})

test('old shapes and clips go, but locked clips stay', async () => {
  const { doc } = tangle()
  const [a, b] = Object.values(doc.connections)
  a.cable.path = [
    { x: 0, y: 0 },
    { x: 5, y: 900 },
    { x: 9, y: 9 },
  ]
  addClip(doc, a.id, { x: 400, y: 900 }, 0)
  addClip(doc, b.id, { x: 500, y: 900 }, 0)
  b.cable.clips[0].locked = true
  const after = await untangle(doc)
  expect(after.connections[a.id].cable.clips).toEqual([])
  expect(after.connections[a.id].cable.path).not.toContainEqual({ x: 5, y: 900 })
  expect(after.connections[b.id].cable.clips).toEqual(b.cable.clips)
})

test('a bundle stays a bundle and its ties move with the cables', async () => {
  const { doc } = tangle()
  const members = Object.keys(doc.connections).slice(0, 2)
  bundle(doc, members, [{ x: -900, y: -900, angle: 0 }])
  const after = await untangle(doc)
  const [b] = Object.values(after.bundles)
  expect([...b.members].sort()).toEqual([...members].sort())
  for (const t of b.ties) expect(t.x).toBeGreaterThan(-500)
})

test('a workspace with no connections still gets laid out without overlaps', async () => {
  const doc = createDoc('Loose')
  for (let i = 0; i < 9; i++) addNode(doc, createNode(genericNode, { x: i * 5, y: i * 5 }))
  expect(overlaps(await untangle(doc))).toEqual([])
})

/** Cables that pass behind a node they are not plugged into. */
function hidden(doc: Doc): string[] {
  return Object.values(doc.connections)
    .filter((c) => runsBehind(doc, c.id))
    .map((c) => `${doc.nodes[c.from.nodeId].name} to ${doc.nodes[c.to.nodeId].name}`)
}

test('cables that skip over a node go around it', async () => {
  // Chains with shortcuts, in every size, so that routes with one, two and more bends turn up.
  for (let count = 3; count <= 9; count++) {
    const doc = createDoc('Skips')
    const ids = Array.from({ length: count }, (_, i) =>
      addNode(doc, { ...createNode(genericNode, { x: 0, y: i * 100 }), name: `N${i}` }),
    )
    const wire = (a: number, b: number) =>
      connect(
        doc,
        { nodeId: ids[a], portId: doc.nodes[ids[a]].ports[1].id },
        { nodeId: ids[b], portId: doc.nodes[ids[b]].ports[0].id },
        'orange',
      )
    for (let i = 1; i < count; i++) wire(i - 1, i)
    for (let i = 2; i < count; i++) wire(i - 2, i)
    if (count > 4) wire(0, count - 1)
    expect(hidden(await untangle(doc)), `${count} nodes`).toEqual([])
  }
})
