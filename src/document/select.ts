import type { Bundle, Clip, Connection, Doc, Group, Id, Node } from './types'

export interface Picked {
  nodes: Node[]
  connections: Connection[]
  groups: Group[]
  clips: { connection: Connection; clip: Clip }[]
  ties: { bundle: Bundle; tie: Clip }[]
}

/** Sorts a set of ids by what they refer to. Ids that no longer exist are left out. */
export function pick(doc: Doc, ids: ReadonlySet<Id>): Picked {
  const out: Picked = { nodes: [], connections: [], groups: [], clips: [], ties: [] }
  if (ids.size === 0) return out
  let found = 0
  for (const id of ids) {
    if (doc.nodes[id]) out.nodes.push(doc.nodes[id])
    else if (doc.connections[id]) out.connections.push(doc.connections[id])
    else if (doc.groups[id]) out.groups.push(doc.groups[id])
    else continue
    found++
  }
  if (found === ids.size) return out
  for (const connection of Object.values(doc.connections)) {
    for (const clip of connection.cable.clips) {
      if (ids.has(clip.id)) out.clips.push({ connection, clip })
    }
  }
  for (const bundle of Object.values(doc.bundles)) {
    for (const tie of bundle.ties) if (ids.has(tie.id)) out.ties.push({ bundle, tie })
  }
  return out
}
