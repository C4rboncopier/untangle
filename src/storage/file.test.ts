import * as fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import { PATH_POINTS } from '../cables/world'
import { addNode, connect, createDoc, createNode, duplicate, newId } from '../document/ops'
import { MAX_CONNECTIONS, MAX_NODES, roomFor } from '../document/rules'
import { randomEdit } from '../document/testing'
import type { Connection, Doc, Id } from '../document/types'
import { genericNode } from '../presets/nodes'
import { MAX_FILE_BYTES, readFileText, writeFileText } from './file'

// biome-ignore lint/suspicious/noExplicitAny: these tests damage plain data in ways no type allows
type Raw = any

function sample(): Doc {
  const doc = createDoc('Sample')
  const a = createNode(genericNode, { x: 0, y: 0 })
  const b = createNode(genericNode, { x: 300, y: 0 })
  addNode(doc, a)
  addNode(doc, b)
  connect(
    doc,
    { nodeId: a.id, portId: a.ports[1].id },
    { nodeId: b.id, portId: b.ports[0].id },
    'orange',
  )
  return doc
}

/** Reads a copy of the sample after `change` has been made to it as plain data. */
function readChanged(change: (raw: Raw) => void) {
  const raw = JSON.parse(writeFileText(sample()))
  change(raw)
  return readFileText(JSON.stringify(raw))
}
const reason = (r: ReturnType<typeof readFileText>) => (r.ok ? 'accepted' : r.reason)

test('a workspace survives being written and read, whatever was done to it', () => {
  fc.assert(
    fc.property(fc.array(fc.nat(1e6), { maxLength: 40 }), (seeds) => {
      const doc = createDoc('Any')
      for (const seed of seeds) randomEdit(doc, seed, genericNode)
      const back = readFileText(writeFileText(doc))
      expect(back).toEqual({ ok: true, doc })
    }),
    { numRuns: 60 },
  )
})

describe('files that are refused', () => {
  test('anything that is not a workspace', () => {
    expect(reason(readFileText('hello'))).toBe('This is not an Untangle file.')
    expect(reason(readFileText('[1, 2]'))).toBe('This is not an Untangle file.')
    expect(reason(readFileText('{"nodes": []}'))).toBe('This is not an Untangle file.')
    expect(reason(readFileText('null'))).toBe('This is not an Untangle file.')
  })

  test('a workspace from a newer version', () => {
    expect(reason(readChanged((d) => (d.schema = 2)))).toBe(
      'This file was made with a newer version of Untangle.',
    )
  })

  test('damaged values, naming where', () => {
    const node = (d: Raw) => Object.values<Raw>(d.nodes)[0]
    expect(reason(readChanged((d) => (node(d).x = 'far')))).toMatch(/damaged.*nodes/)
    expect(reason(readChanged((d) => (node(d).x = 1e12)))).toMatch(/damaged.*nodes/)
    expect(reason(readChanged((d) => (node(d).ports = null)))).toMatch(/damaged.*nodes/)
    expect(reason(readChanged((d) => (node(d).name = 'x'.repeat(5000))))).toMatch(/damaged/)
  })

  test('parts that refer to something missing', () => {
    const result = readChanged((d) => {
      Object.values<Raw>(d.connections)[0].to.nodeId = 'gone'
    })
    expect(reason(result)).toBe('The file is damaged: a connection leads to a missing port.')
  })

  test('an item filed under the wrong id', () => {
    const result = readChanged((d) => {
      const [id, node] = Object.entries<Raw>(d.nodes)[0]
      delete d.nodes[id]
      d.nodes.other = node
    })
    expect(reason(result)).toMatch(/damaged/)
  })

  test('more nodes than can be shown', () => {
    const result = readChanged((d) => {
      const [node] = Object.values<Raw>(d.nodes)
      for (let i = 0; i <= MAX_NODES; i++) d.nodes[`n${i}`] = { ...node, id: `n${i}` }
    })
    expect(reason(result)).toBe('This workspace has more than 2,000 nodes, which is too many.')
  })
})

test('names built into the language cannot be used as ids', () => {
  for (const evil of ['__proto__', 'constructor', 'toString']) {
    const result = readChanged((d) => {
      Object.values<Raw>(d.connections)[0].to.nodeId = evil
    })
    expect(reason(result)).toMatch(/damaged/)
  }
  const text = writeFileText(sample()).replace('"nodes":{', '"nodes":{"__proto__":{"x":1},')
  expect(text).toContain('__proto__')
  readFileText(text)
  expect(({} as Raw).x).toBeUndefined()
})

test('unknown fields are dropped and unknown colors become grey', () => {
  const result = readChanged((d) => {
    d.script = 'alert(1)'
    Object.values<Raw>(d.connections)[0].color = 'url(evil)'
    Object.values<Raw>(d.nodes)[0].color = '#fff'
  })
  if (!result.ok) throw new Error(result.reason)
  expect(result.doc).not.toHaveProperty('script')
  expect(Object.values(result.doc.connections)[0].color).toBe('grey')
  expect(Object.values(result.doc.nodes)[0].color).toBe('')
})

test('the largest workspace that can be made still fits in a file that can be opened', () => {
  const doc = createDoc('Large')
  const ids: Id[] = []
  for (let i = 0; i < MAX_NODES; i++) {
    const n = createNode({ ...genericNode, name: `Service number ${i}` }, { x: i * 7.25, y: 0 })
    ids.push(addNode(doc, n))
  }
  const path = Array.from({ length: PATH_POINTS }, (_, i) => ({ x: 1234.56 + i, y: -9876.54 }))
  for (let i = 0; i < MAX_CONNECTIONS; i++) {
    const [a, b] = [doc.nodes[ids[i % 1999]], doc.nodes[ids[1999 - (i % 3)]]]
    const c: Connection = {
      directed: true,
      label: 'A label of some length',
      color: 'orange',
      category: '',
      meta: {},
      id: newId(),
      from: { nodeId: a.id, portId: a.ports[1].id },
      to: { nodeId: b.id, portId: b.ports[0].id },
      cable: { path, slack: null, clips: [] },
    }
    doc.connections[c.id] = c
    doc.cableOrder.push(c.id)
  }
  expect(new Blob([writeFileText(doc)]).size).toBeLessThan(MAX_FILE_BYTES * 0.8)
})

test('a workspace cannot be grown past what a file may hold', () => {
  const doc = createDoc('Full')
  const first = createNode(genericNode, { x: 0, y: 0 })
  addNode(doc, first)
  let ids = [first.id]
  while (ids.length > 0 && Object.keys(doc.nodes).length <= MAX_NODES) {
    ids = duplicate(doc, Object.keys(doc.nodes), 10, 10)
  }
  expect(ids).toEqual([])
  expect(Object.keys(doc.nodes)).toHaveLength(1024)
  expect(roomFor(doc, MAX_NODES - 1024).ok).toBe(true)
  expect(roomFor(doc, MAX_NODES - 1023)).toEqual({
    ok: false,
    reason: 'A workspace holds up to 2,000 nodes and 5,000 connections.',
  })
  expect(readFileText(writeFileText(doc)).ok).toBe(true)
})
