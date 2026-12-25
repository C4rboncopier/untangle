import type { Doc, Id } from './types'

export interface Analysis {
  /** Nodes nothing is plugged into. */
  alone: Id[]
  /** Sets of nodes that all lead back to each other. */
  loops: Id[][]
  /** Nodes by number of cables, most first, without those that have none. */
  busiest: { id: Id; count: number }[]
}

export function analyze(doc: Doc): Analysis {
  const count = new Map<Id, number>(Object.keys(doc.nodes).map((id) => [id, 0]))
  const next = new Map<Id, Id[]>()
  for (const c of Object.values(doc.connections)) {
    count.set(c.from.nodeId, (count.get(c.from.nodeId) ?? 0) + 1)
    if (c.to.nodeId !== c.from.nodeId) count.set(c.to.nodeId, (count.get(c.to.nodeId) ?? 0) + 1)
    if (!c.directed) continue
    const list = next.get(c.from.nodeId)
    if (list) list.push(c.to.nodeId)
    else next.set(c.from.nodeId, [c.to.nodeId])
  }
  const all = [...count].map(([id, n]) => ({ id, count: n }))
  return {
    alone: all.filter((n) => n.count === 0).map((n) => n.id),
    loops: findLoops(Object.keys(doc.nodes), next),
    busiest: all.filter((n) => n.count > 0).sort((a, b) => b.count - a.count),
  }
}

/** Tarjan's strongly connected components, with its own stack so long chains can't overflow. */
function findLoops(ids: readonly Id[], next: ReadonlyMap<Id, Id[]>): Id[][] {
  const order = new Map<Id, number>()
  const low = new Map<Id, number>()
  const open: Id[] = []
  const isOpen = new Set<Id>()
  const loops: Id[][] = []
  const enter = (id: Id) => {
    order.set(id, order.size)
    low.set(id, order.get(id)!)
    open.push(id)
    isOpen.add(id)
    return { id, at: 0 }
  }
  for (const start of ids) {
    if (order.has(start)) continue
    const path = [enter(start)]
    while (path.length > 0) {
      const step = path[path.length - 1]
      const to = next.get(step.id)?.[step.at++]
      if (to !== undefined) {
        if (!order.has(to)) path.push(enter(to))
        else if (isOpen.has(to)) low.set(step.id, Math.min(low.get(step.id)!, order.get(to)!))
        continue
      }
      path.pop()
      const parent = path.at(-1)
      if (parent) low.set(parent.id, Math.min(low.get(parent.id)!, low.get(step.id)!))
      if (low.get(step.id) !== order.get(step.id)) continue
      const members = open.splice(open.indexOf(step.id))
      for (const m of members) isOpen.delete(m)
      if (members.length > 1 || next.get(step.id)?.includes(step.id)) loops.push(members)
    }
  }
  return loops
}
