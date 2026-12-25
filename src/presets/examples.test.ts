import { describe, expect, test } from 'vitest'
import { findProblems } from '../document/check'
import { readFileText, writeFileText } from '../storage/file'
import { buildExample, examples } from './examples'

describe.each(examples.map((e) => [e.name, e] as const))('%s', (_, example) => {
  const doc = buildExample(example)

  test('has every node and cable it lists', () => {
    expect(Object.keys(doc.nodes)).toHaveLength(Object.keys(example.nodes).length)
    expect(Object.keys(doc.connections)).toHaveLength(example.wires.length)
    expect(Object.keys(doc.bundles)).toHaveLength(example.bundles?.length ?? 0)
    expect(findProblems(doc)).toEqual([])
  })

  test('opens as a file', () => {
    expect(readFileText(writeFileText(doc)).ok).toBe(true)
  })

  test('has no nodes on top of each other', () => {
    const all = Object.values(doc.nodes)
    for (const a of all) {
      for (const b of all) {
        if (a === b) continue
        const apart =
          a.x >= b.x + b.w + 20 ||
          b.x >= a.x + a.w + 20 ||
          a.y >= b.y + b.h + 20 ||
          b.y >= a.y + a.h + 20
        expect(apart, `${a.name} and ${b.name}`).toBe(true)
      }
    }
  })
})

test('each time makes a separate workspace', () => {
  expect(buildExample(examples[0]).id).not.toBe(buildExample(examples[0]).id)
})
