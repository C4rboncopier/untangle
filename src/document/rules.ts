import type { Doc, End, Id, Port } from './types'

export type Verdict = { ok: true } | { ok: false; reason: string }

const no = (reason: string): Verdict => ({ ok: false, reason })

/** The most a workspace may hold, so that it always fits in a file that can be opened again. */
export const MAX_NODES = 2000
export const MAX_CONNECTIONS = 5000

export function roomFor(doc: Doc, nodes: number, connections = 0): Verdict {
  const fits =
    Object.keys(doc.nodes).length + nodes <= MAX_NODES &&
    Object.keys(doc.connections).length + connections <= MAX_CONNECTIONS
  if (fits) return { ok: true }
  const [n, c] = [MAX_NODES, MAX_CONNECTIONS].map((m) => m.toLocaleString('en'))
  return no(`A workspace holds up to ${n} nodes and ${c} connections.`)
}

export function findPort(doc: Doc, end: End): Port | undefined {
  return doc.nodes[end.nodeId]?.ports.find((p) => p.id === end.portId)
}

const sameEnd = (a: End, b: End) => a.nodeId === b.nodeId && a.portId === b.portId

/** Whether a cable may join two ports. `ignoring` is a connection being moved, if any. */
export function canConnect(doc: Doc, a: End, b: End, ignoring?: Id): Verdict {
  const pa = findPort(doc, a)
  const pb = findPort(doc, b)
  if (!pa || !pb) return no('That port no longer exists')
  if (sameEnd(a, b)) return no('A cable needs two different ports')
  if (pa.dir === 'in' && pb.dir === 'in') return no('Both ends are inputs')
  if (pa.dir === 'out' && pb.dir === 'out') return no('Both ends are outputs')
  if (pa.type && pb.type && pa.type !== pb.type) return no(`${pa.type} does not fit ${pb.type}`)

  const others = Object.values(doc.connections).filter((c) => c.id !== ignoring)
  if (others.length >= MAX_CONNECTIONS) return no('This workspace is full')
  const joined = others.some(
    (c) => (sameEnd(c.from, a) && sameEnd(c.to, b)) || (sameEnd(c.from, b) && sameEnd(c.to, a)),
  )
  if (joined) return no('Already connected')
  for (const [port, end] of [
    [pa, a],
    [pb, b],
  ] as const) {
    if (port.capacity === null) continue
    const used = others.filter((c) => sameEnd(c.from, end) || sameEnd(c.to, end)).length
    if (used >= port.capacity) {
      const limit = port.capacity === 1 ? 'only one cable' : `only ${port.capacity} cables`
      return no(`${port.name || 'This port'} takes ${limit}`)
    }
  }
  return { ok: true }
}

/** Puts the sending end first. Undirected when neither port has a fixed direction. */
export function orient(doc: Doc, a: End, b: End): { from: End; to: End; directed: boolean } {
  const da = findPort(doc, a)?.dir
  const db = findPort(doc, b)?.dir
  const swap = da === 'in' || db === 'out'
  return { from: swap ? b : a, to: swap ? a : b, directed: !(da === 'both' && db === 'both') }
}
