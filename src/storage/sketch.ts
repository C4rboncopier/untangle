import { endPoint } from '../document/holds'
import { type Bounds, boundsOf } from '../document/layout'
import type { Doc } from '../document/types'

/** A tiny picture of a workspace, kept as shapes so it can follow the theme. */
export interface Sketch {
  box: Bounds
  /** x, y, w, h */
  nodes: [number, number, number, number][]
  /** Color name, then x and y in turn. */
  cables: [string, number[]][]
}

/** Beyond this many, a thumbnail would only be a smudge. */
const MOST = 160

export function sketchOf(doc: Doc): Sketch {
  const nodes = Object.values(doc.nodes).slice(0, MOST)
  const shown = new Set(nodes.map((n) => n.id))
  const cables = Object.values(doc.connections)
    .filter((c) => shown.has(c.from.nodeId) && shown.has(c.to.nodeId))
    .slice(0, MOST)
  return {
    box: boundsOf(nodes) ?? { x: 0, y: 0, w: 1, h: 1 },
    nodes: nodes.map((n) => [n.x, n.y, n.w, n.h].map(Math.round) as Sketch['nodes'][number]),
    cables: cables.map((c) => {
      const ends = [endPoint(doc, c.from), endPoint(doc, c.to)].filter((p) => p !== null)
      const path = c.cable.path.length > 1 ? c.cable.path : ends
      return [c.color, path.flatMap((p) => [Math.round(p.x), Math.round(p.y)])]
    }),
  }
}
