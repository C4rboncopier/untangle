import * as fc from 'fast-check'
import { describe, expect, test, vi } from 'vitest'
import { findProblems } from './check'
import { addNode, connect, createDoc, createNode, moveNodes } from './ops'
import { DocumentStore } from './store'
import { randomEdit } from './testing'
import type { NodeTemplate } from './types'

const box: NodeTemplate = {
  preset: 'generic',
  name: 'Box',
  icon: 'box',
  ports: [
    { name: 'In', dir: 'in', side: 'left', type: '', capacity: null },
    { name: 'Out', dir: 'out', side: 'right', type: '', capacity: null },
  ],
}

function setup() {
  const doc = createDoc('Test')
  const a = addNode(doc, createNode(box, { x: 0, y: 0 }))
  const b = addNode(doc, createNode(box, { x: 300, y: 0 }))
  const port = (id: string, i: number) => ({ nodeId: id, portId: doc.nodes[id].ports[i].id })
  const c = connect(doc, port(a, 1), port(b, 0), 'orange')!
  return { store: new DocumentStore(doc), a, b, c }
}

describe('DocumentStore', () => {
  test('undo and redo restore the exact document', () => {
    const { store, a } = setup()
    const before = store.doc
    store.transact('Move', (d) => moveNodes(d, [a], 50, 0))
    const after = store.doc
    store.undo()
    expect(store.doc).toBe(before)
    store.redo()
    expect(store.doc).toBe(after)
  })

  test('only the last 200 edits are kept', () => {
    const { store, a } = setup()
    for (let i = 0; i < 230; i++) store.transact('Move', (d) => moveNodes(d, [a], 1, 0))
    while (store.canUndo) store.undo()
    expect(store.doc.nodes[a].x).toBe(30)
  })

  test('an edit that changes nothing leaves no history', () => {
    const { store, a } = setup()
    store.transact('Move', (d) => moveNodes(d, [a], 0, 0))
    expect(store.canUndo).toBe(false)
  })

  test('a drag with many updates is one history entry', () => {
    const { store, a } = setup()
    store.begin('Move')
    for (let i = 0; i < 100; i++) store.preview((d) => moveNodes(d, [a], 1, 0))
    store.commit()
    expect(store.doc.nodes[a].x).toBe(100)
    store.undo()
    expect(store.doc.nodes[a].x).toBe(0)
    expect(store.canUndo).toBe(false)
  })

  test('cancelling a drag restores the document and leaves no history', () => {
    const { store, a } = setup()
    const before = store.doc
    store.begin('Move')
    store.preview((d) => moveNodes(d, [a], 30, 0))
    store.cancel()
    expect(store.doc).toBe(before)
    expect(store.canUndo).toBe(false)
  })

  test('a new edit clears redo', () => {
    const { store, a } = setup()
    store.transact('Move', (d) => moveNodes(d, [a], 1, 0))
    store.undo()
    store.transact('Move', (d) => moveNodes(d, [a], 2, 0))
    expect(store.canRedo).toBe(false)
  })

  test('a resting cable shape joins the edit that caused it', () => {
    const { store, a, c } = setup()
    const before = store.doc
    store.transact('Move', (d) => moveNodes(d, [a], 50, 0))
    store.settlePaths([
      [
        c,
        [
          { x: 1, y: 1 },
          { x: 2, y: 2 },
        ],
      ],
    ])
    expect(store.doc.connections[c].cable.path).toHaveLength(2)
    store.undo()
    expect(store.doc).toBe(before)
    expect(store.canUndo).toBe(false)
    store.redo()
    expect(store.doc.connections[c].cable.path).toHaveLength(2)
  })

  test('settling can only change cable paths', () => {
    const { store, c } = setup()
    const { cable: _, ...before } = store.doc.connections[c]
    const nodes = store.doc.nodes
    store.settlePaths([
      [c, [{ x: 1, y: 1 }]],
      ['missing', [{ x: 1, y: 1 }]],
    ])
    const { cable: __, ...after } = store.doc.connections[c]
    expect(after).toEqual(before)
    expect(store.doc.nodes).toBe(nodes)
    expect(Object.keys(store.doc.connections)).toEqual([c])
  })

  test('moving shapes are flushed before a new edit opens and before undo', () => {
    const { store, a } = setup()
    store.transact('Move', (d) => moveNodes(d, [a], 1, 0))
    store.flush = vi.fn()
    store.transact('Move', (d) => moveNodes(d, [a], 1, 0))
    store.undo()
    expect(store.flush).toHaveBeenCalledTimes(2)
  })

  test('listeners hear what kind of change happened', () => {
    const { store, a } = setup()
    const kinds: string[] = []
    store.subscribe((change) => kinds.push(change.kind))
    store.transact('Move', (d) => moveNodes(d, [a], 1, 0))
    store.begin('Move')
    store.preview((d) => moveNodes(d, [a], 1, 0))
    store.commit()
    store.undo()
    store.redo()
    store.load(createDoc('Other'))
    expect(kinds).toEqual(['edit', 'preview', 'edit', 'undo', 'redo', 'load'])
  })

  test('any run of edits undoes to the original and redoes to the result', () => {
    fc.assert(
      fc.property(fc.array(fc.nat(), { minLength: 1, maxLength: 40 }), (seeds) => {
        const { store } = setup()
        const original = store.doc
        for (const seed of seeds) store.transact('Edit', (d) => randomEdit(d, seed, box))
        const result = store.doc
        while (store.canUndo) store.undo()
        expect(store.doc).toEqual(original)
        while (store.canRedo) store.redo()
        expect(store.doc).toEqual(result)
      }),
      { numRuns: 150 },
    )
  })

  test('no run of edits leaves a reference to something missing', () => {
    fc.assert(
      fc.property(fc.array(fc.nat(), { minLength: 1, maxLength: 60 }), (seeds) => {
        const { store } = setup()
        for (const seed of seeds) {
          store.transact('Edit', (d) => randomEdit(d, seed, box))
          expect(findProblems(store.doc)).toEqual([])
        }
      }),
      { numRuns: 150 },
    )
  })
})
