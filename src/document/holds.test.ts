import { expect, test } from 'vitest'
import { holdsFor, LANE, laneOrder, trunkTies } from './holds'
import { addClip, addNode, bundle, connect, createDoc, createNode } from './ops'
import type { NodeTemplate } from './types'

const box: NodeTemplate = {
  preset: 'generic',
  name: 'Box',
  icon: 'box',
  ports: [
    { name: 'In', dir: 'both', side: 'left', type: '', capacity: null },
    { name: 'Out', dir: 'both', side: 'right', type: '', capacity: null },
  ],
}

/** Two rows of nodes 600 px apart, wired straight across. */
function rows(count: number) {
  const doc = createDoc('Test')
  const cables = Array.from({ length: count }, (_, i) => {
    const a = createNode(box, { x: 0, y: i * 120 })
    const b = createNode(box, { x: 600, y: i * 120 })
    addNode(doc, a)
    addNode(doc, b)
    const flip = i % 2 === 1
    const left = { nodeId: a.id, portId: a.ports[1].id }
    const right = { nodeId: b.id, portId: b.ports[0].id }
    return connect(doc, flip ? right : left, flip ? left : right, 'orange')!
  })
  return { doc, cables }
}

test('each bundled cable gets its own lane, and runs straight through the tie', () => {
  const { doc, cables } = rows(3)
  bundle(doc, cables, [{ x: 400, y: 100, angle: 0 }])
  cables.forEach((c, i) => {
    const holds = holdsFor(doc, c)
    expect(holds).toHaveLength(3)
    expect(holds[1].x).toBe(400)
    for (const h of holds) expect(h.y).toBeCloseTo(100 + (i - 1) * LANE)
    // Before, at, after: in the direction this cable runs.
    const step = i % 2 === 1 ? -1 : 1
    expect(Math.sign(holds[1].x - holds[0].x)).toBe(step)
    expect(Math.sign(holds[2].x - holds[1].x)).toBe(step)
  })
})

test('a cable running the other way passes the ties in the opposite order', () => {
  const { doc, cables } = rows(2)
  bundle(doc, cables, [
    { x: 300, y: 100, angle: 0 },
    { x: 500, y: 100, angle: 0 },
  ])
  const { ties } = Object.values(doc.bundles)[0]
  const passed = (c: string) =>
    holdsFor(doc, c)
      .filter((h) => ties.some((t) => t.id === h.id))
      .map((h) => h.x)
  expect(passed(cables[0])).toEqual([300, 500])
  expect(passed(cables[1])).toEqual([500, 300])
})

test('the tied stretch is taut and nothing else, whichever way the cable runs', () => {
  const { doc, cables } = rows(2)
  bundle(doc, cables, [
    { x: 300, y: 100, angle: 0 },
    { x: 500, y: 100, angle: 0 },
  ])
  addClip(doc, cables[0], { x: 220, y: 40 }, 0)
  // A clip, then a lead-in, two ties and a lead-out.
  expect(holdsFor(doc, cables[0]).map((h) => h.taut)).toEqual([false, true, true, true, false])
  expect(holdsFor(doc, cables[1]).map((h) => h.taut)).toEqual([true, true, true, false])
})

test('clips before and after a tie keep their place', () => {
  const { doc, cables } = rows(2)
  bundle(doc, cables, [{ x: 400, y: 60, angle: 0 }])
  addClip(doc, cables[0], { x: 550, y: 40 }, 0)
  addClip(doc, cables[0], { x: 220, y: 40 }, 0)
  const xs = holdsFor(doc, cables[0]).map((h) => h.x)
  expect(xs).toEqual(xs.toSorted((a, b) => a - b))
  expect(xs[0]).toBe(220)
  expect(xs[4]).toBe(550)
})

test('lanes follow the order of the cable ends, so they do not cross at the tie', () => {
  const { doc, cables } = rows(4)
  const shuffled = [cables[2], cables[0], cables[3], cables[1]]
  expect(laneOrder(doc, shuffled, 0)).toEqual(cables)
})

test('a new bundle gets two ties along the way the cables run, whatever their direction', () => {
  const line = (y: number) => [
    { x: 0, y },
    { x: 600, y },
  ]
  const ties = trunkTies([line(0), line(100).toReversed()])
  expect(ties).toHaveLength(2)
  expect(ties[0].x).toBeLessThan(ties[1].x)
  for (const t of ties) {
    expect(t.y).toBeCloseTo(50)
    expect(t.angle).toBeCloseTo(0)
  }
})

test('a short bundle gets one tie', () => {
  const ties = trunkTies([
    [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ],
    [
      { x: 0, y: 20 },
      { x: 100, y: 20 },
    ],
  ])
  expect(ties).toEqual([{ x: 50, y: 10, angle: 0 }])
})
