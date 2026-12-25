import { expect, test } from 'vitest'
import { genericNode } from '../presets/nodes'
import { analyze } from './analysis'
import { addNode, connect, createDoc, createNode } from './ops'
import type { Id } from './types'

function build(names: string, wires: string[]) {
  const doc = createDoc('Test')
  const ids: Record<string, Id> = {}
  for (const name of names) {
    ids[name] = addNode(doc, { ...createNode(genericNode, { x: 0, y: 0 }), name })
  }
  for (const [a, b] of wires) {
    connect(
      doc,
      { nodeId: ids[a], portId: doc.nodes[ids[a]].ports[1].id },
      { nodeId: ids[b], portId: doc.nodes[ids[b]].ports[0].id },
      'orange',
    )
  }
  return { doc, ids, named: (list: Id[]) => list.map((id) => doc.nodes[id].name).join('') }
}

test('finds nodes nothing is connected to', () => {
  const { doc, named } = build('ABCD', ['AB'])
  expect(named(analyze(doc).alone)).toBe('CD')
})

test('finds loops, each with all of its nodes, and only real ones', () => {
  // H and I are a loop that also leads into one found before it.
  const wires = ['AB', 'BC', 'CA', 'CD', 'DE', 'ED', 'FG', 'AF', 'AG', 'HA', 'HI', 'IH']
  const { doc, named } = build('ABCDEFGHI', wires)
  expect(
    analyze(doc)
      .loops.map((l) => [...named(l)].sort().join(''))
      .sort(),
  ).toEqual(['ABC', 'DE', 'HI'])
})

test('a cable without a direction cannot make a loop', () => {
  const { doc } = build('AB', ['AB', 'BA'])
  Object.values(doc.connections)[0].directed = false
  expect(analyze(doc).loops).toEqual([])
})

test('a very long chain does not run out of room', () => {
  const doc = createDoc('Chain')
  let last = createNode(genericNode, { x: 0, y: 0 })
  addNode(doc, last)
  for (let i = 0; i < 1999; i++) {
    const next = createNode(genericNode, { x: 0, y: 0 })
    addNode(doc, next)
    connect(
      doc,
      { nodeId: last.id, portId: last.ports[1].id },
      { nodeId: next.id, portId: next.ports[0].id },
      'orange',
    )
    last = next
  }
  expect(analyze(doc).loops).toEqual([])
}, 20_000)

test('finds the busiest nodes, most connected first', () => {
  const { doc, named } = build('ABCDE', ['AB', 'AC', 'AD', 'AE', 'BC', 'BD'])
  const { busiest } = analyze(doc)
  expect(named(busiest.map((b) => b.id))).toBe('ABCDE')
  expect(busiest.slice(0, 2).map((b) => b.count)).toEqual([4, 3])
})
