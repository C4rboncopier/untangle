import { findPort } from './rules'
import type { Doc, End, Id } from './types'

/**
 * Everything wrong with how the parts of a document refer to each other, in plain words.
 * Empty for a valid document. Every edit must leave it empty, and so must every import.
 */
export function findProblems(doc: Doc): string[] {
  const problems: string[] = []
  const named = (id: Id) => doc.nodes[id]?.name || 'a node'
  const uses = new Map<Id, number>()

  for (const n of Object.values(doc.nodes)) {
    if (n.groupId && !doc.groups[n.groupId]) problems.push(`${named(n.id)} is in a missing group`)
    if (new Set(n.ports.map((p) => p.id)).size < n.ports.length) {
      problems.push(`${named(n.id)} has the same port twice`)
    }
  }

  const pairs = new Set<string>()
  for (const c of Object.values(doc.connections)) {
    const from = findPort(doc, c.from)
    const to = findPort(doc, c.to)
    if (!from || !to) {
      problems.push('a connection leads to a missing port')
      continue
    }
    const between = `${named(c.from.nodeId)} and ${named(c.to.nodeId)}`
    const key = (e: End) => `${e.nodeId} ${e.portId}`
    const pair = [key(c.from), key(c.to)].sort().join(' ')
    if (key(c.from) === key(c.to)) problems.push(`a cable on ${named(c.from.nodeId)} joins itself`)
    else if (pairs.has(pair)) problems.push(`${between} are connected twice at the same ports`)
    pairs.add(pair)
    if (from.dir === 'in' || to.dir === 'out') {
      problems.push(`the connection between ${between} runs from an input or into an output`)
    }
    if (from.type && to.type && from.type !== to.type) {
      problems.push(`the connection between ${between} joins ports that do not fit`)
    }
    for (const e of [c.from, c.to]) uses.set(e.portId, (uses.get(e.portId) ?? 0) + 1)
  }
  for (const n of Object.values(doc.nodes)) {
    for (const p of n.ports) {
      if (p.capacity !== null && (uses.get(p.id) ?? 0) > p.capacity) {
        problems.push(`${p.name || 'a port'} on ${named(n.id)} has too many cables`)
      }
    }
  }

  const bundled = new Set<Id>()
  for (const b of Object.values(doc.bundles)) {
    if (b.members.length < 2 || b.ties.length === 0) problems.push('a bundle is incomplete')
    for (const m of b.members) {
      if (!doc.connections[m]) problems.push('a bundle holds a missing connection')
      if (bundled.has(m)) problems.push('a connection is bundled twice')
      bundled.add(m)
    }
  }
  for (const g of Object.values(doc.groups)) {
    if (!Object.values(doc.nodes).some((n) => n.groupId === g.id)) {
      problems.push(`the group ${g.name || 'without a name'} is empty`)
    }
  }
  const order = [...doc.cableOrder].sort()
  if (order.join() !== Object.keys(doc.connections).sort().join()) {
    problems.push('the order of the cables does not match the connections')
  }
  return problems
}
