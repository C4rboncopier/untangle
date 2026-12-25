/** Helpers for tests only: random edits, and a check that a document is self-consistent. */
import {
  addClip,
  addNode,
  addPort,
  bundle,
  connect,
  createNode,
  disconnect,
  duplicate,
  groupNodes,
  moveNodes,
  reconnect,
  removeNodes,
  removePort,
  resetCable,
  unbundle,
  ungroup,
  updatePort,
} from './ops'
import type { Doc, NodeTemplate } from './types'

/** Performs one edit chosen by `seed`. The same seed on the same document picks the same kind. */
export function randomEdit(doc: Doc, seed: number, template: NodeTemplate): void {
  let state = seed + 1
  const next = (n: number) => {
    state = (state * 1103515245 + 12345) % 2147483648
    return n > 0 ? Math.floor((state / 2147483648) * n) : 0
  }
  const nodes = Object.keys(doc.nodes)
  const cables = Object.keys(doc.connections)
  const node = nodes[next(nodes.length)]
  const cable = cables[next(cables.length)]
  const some = (list: string[]) => list.filter(() => next(2) === 0)
  const anyEnd = () => {
    const nodeId = nodes[next(nodes.length)]
    const ports = doc.nodes[nodeId]?.ports ?? []
    return { nodeId, portId: ports[next(ports.length)]?.id ?? '' }
  }
  const actions: (() => void)[] = [
    () => addNode(doc, createNode(template, { x: next(900), y: next(900) })),
    () => moveNodes(doc, some(nodes), next(50), next(50)),
    () => connect(doc, anyEnd(), anyEnd(), 'orange'),
    () => connect(doc, anyEnd(), anyEnd(), 'teal'),
    () => node && removeNodes(doc, [node]),
    () => node && addPort(doc, node, { ...template.ports[next(template.ports.length)] }),
    () => node && removePort(doc, node, anyEnd().portId),
    () => node && updatePort(doc, node, doc.nodes[node].ports[0]?.id ?? '', { dir: 'out' }),
    () => cable && disconnect(doc, [cable]),
    () => cable && reconnect(doc, cable, next(2) ? 'from' : 'to', anyEnd()),
    () => cable && addClip(doc, cable, { x: next(500), y: next(500) }, 0),
    () => cable && resetCable(doc, cable),
    () => bundle(doc, some(cables), [{ x: 10, y: 10, angle: 0 }]),
    () => unbundle(doc, some(cables)),
    () => groupNodes(doc, some(nodes), 'Group'),
    () => {
      const g = Object.keys(doc.groups)[0]
      if (g) ungroup(doc, g)
    },
    () => nodes.length < 40 && duplicate(doc, some(nodes), 20, 20),
  ]
  actions[next(actions.length)]()
}

/** Everything in a document that points at something missing. Empty for a valid document. */
export function danglingReferences(doc: Doc): string[] {
  const problems: string[] = []
  const hasPort = (nodeId: string, portId: string) =>
    doc.nodes[nodeId]?.ports.some((p) => p.id === portId)
  for (const c of Object.values(doc.connections)) {
    for (const end of [c.from, c.to]) {
      if (!hasPort(end.nodeId, end.portId)) problems.push(`connection ${c.id} has a missing port`)
    }
  }
  for (const b of Object.values(doc.bundles)) {
    if (b.members.length < 2) problems.push(`bundle ${b.id} is too small`)
    for (const m of b.members) if (!doc.connections[m]) problems.push(`bundle ${b.id} lost ${m}`)
  }
  for (const n of Object.values(doc.nodes)) {
    if (n.groupId && !doc.groups[n.groupId]) problems.push(`node ${n.id} has a missing group`)
  }
  for (const g of Object.keys(doc.groups)) {
    if (!Object.values(doc.nodes).some((n) => n.groupId === g)) problems.push(`group ${g} is empty`)
  }
  const order = [...doc.cableOrder].sort()
  if (order.join() !== Object.keys(doc.connections).sort().join()) {
    problems.push('cable order does not match the connections')
  }
  return problems
}
