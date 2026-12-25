import { expect, test } from 'vitest'
import { addNode, connect, createDoc, createNode } from '../document/ops'
import { genericNode } from '../presets/nodes'
import { countCrossings, measure } from './measure'

const line = (...n: number[]) =>
  Array.from({ length: n.length / 2 }, (_, i) => ({ x: n[i * 2], y: n[i * 2 + 1] }))

test('counts each place where two lines cross', () => {
  const across = line(0, 50, 100, 50)
  expect(countCrossings([across, line(50, 0, 50, 100)])).toBe(1)
  expect(countCrossings([across, line(0, 60, 100, 60)])).toBe(0)
  // A zigzag crosses three times.
  expect(countCrossings([across, line(10, 0, 30, 100, 60, 0, 80, 100)])).toBe(3)
})

test('a line is not said to cross itself', () => {
  expect(countCrossings([line(0, 0, 100, 0, 100, 100, 50, 100, 50, -50)])).toBe(0)
})

test('a crossing exactly at a corner counts once', () => {
  expect(countCrossings([line(0, 50, 50, 50, 100, 50), line(50, 0, 50, 100)])).toBe(1)
})

test('many lines are counted the same as checking every pair', () => {
  const lines = Array.from({ length: 60 }, (_, i) =>
    line(
      (i * 137) % 900,
      (i * 71) % 700,
      (i * 53) % 900,
      (i * 191) % 700,
      (i * 97) % 900,
      (i * 29) % 700,
    ),
  )
  let expected = 0
  for (let i = 0; i < lines.length; i++) {
    for (let j = i + 1; j < lines.length; j++) expected += countCrossings([lines[i], lines[j]])
  }
  expect(expected).toBeGreaterThan(100)
  expect(countCrossings(lines)).toBe(expected)
})

test('cables sharing a port do not count as crossing there', () => {
  const doc = createDoc('Test')
  const [a, b, c] = [0, 200, -200].map((y, i) => {
    const n = createNode(genericNode, { x: i === 0 ? 0 : 500, y })
    addNode(doc, n)
    return n
  })
  for (const to of [b, c]) {
    connect(
      doc,
      { nodeId: a.id, portId: a.ports[1].id },
      { nodeId: to.id, portId: to.ports[0].id },
      'orange',
    )
  }
  const { crossings, length } = measure(doc)
  expect(crossings).toBe(0)
  expect(length).toBeGreaterThan(700)
})
