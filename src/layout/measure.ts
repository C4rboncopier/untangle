import { curveThrough, layPath } from '../cables/geometry'
import { endPoint, holdsFor } from '../document/holds'
import type { Doc, Id, Point } from '../document/types'

export interface Measures {
  crossings: number
  /** Total length of cable, px. */
  length: number
}

/** The line a cable follows: its saved shape, or the one it would be laid in. */
export function shapeOf(doc: Doc, id: Id): Point[] {
  const c = doc.connections[id]
  if (c.cable.path.length > 1) return curveThrough(c.cable.path, 3)
  const from = endPoint(doc, c.from)
  const to = endPoint(doc, c.to)
  if (!from || !to) return []
  const slack = c.cable.slack ?? doc.settings.slack
  const stops = [from, ...holdsFor(doc, id).map((h) => ({ ...h, dir: null })), to]
  const out: Point[] = [from]
  for (let i = 1; i < stops.length; i++) {
    const a = stops[i - 1]
    const b = stops[i]
    const spare = 'taut' in a && a.taut ? 0 : slack
    out.push(...layPath(a, a.dir, b, b.dir, spare, 12).slice(1))
  }
  return out
}

export function measure(doc: Doc): Measures {
  const all = Object.values(doc.connections)
  const lines = all.map((c) => shapeOf(doc, c.id))
  let length = 0
  for (const l of lines) {
    for (let i = 1; i < l.length; i++)
      length += Math.hypot(l[i].x - l[i - 1].x, l[i].y - l[i - 1].y)
  }
  // Cables on the same port, or side by side in a bundle, meet without being tangled.
  const together = new Map<Id, Set<Id>>()
  const join = (key: Id, id: Id) => {
    const set = together.get(id) ?? new Set()
    together.set(id, set.add(key))
  }
  for (const c of all) {
    join(c.from.portId, c.id)
    join(c.to.portId, c.id)
  }
  for (const b of Object.values(doc.bundles)) for (const m of b.members) join(b.id, m)
  const related = (i: number, j: number) => {
    const others = together.get(all[j].id)
    return [...(together.get(all[i].id) ?? [])].some((k) => others?.has(k))
  }
  return { crossings: countCrossings(lines, related), length }
}

const CELL = 160

/** How many times different lines cross. `skip` leaves out pairs, by their place in the list. */
export function countCrossings(
  lines: readonly (readonly Point[])[],
  skip: (i: number, j: number) => boolean = () => false,
): number {
  // Only segments that pass through the same square of the table can cross.
  const cells = new Map<string, [line: number, segment: number][]>()
  lines.forEach((l, i) => {
    for (let s = 1; s < l.length; s++) {
      const [a, b] = [l[s - 1], l[s]]
      const right = Math.floor(Math.max(a.x, b.x) / CELL)
      const bottom = Math.floor(Math.max(a.y, b.y) / CELL)
      for (let x = Math.floor(Math.min(a.x, b.x) / CELL); x <= right; x++) {
        for (let y = Math.floor(Math.min(a.y, b.y) / CELL); y <= bottom; y++) {
          const key = `${x} ${y}`
          const cell = cells.get(key)
          if (cell) cell.push([i, s])
          else cells.set(key, [[i, s]])
        }
      }
    }
  })
  let count = 0
  for (const [key, cell] of cells) {
    for (let p = 0; p < cell.length; p++) {
      for (let q = p + 1; q < cell.length; q++) {
        const [i, s] = cell[p]
        const [j, t] = cell[q]
        if (i === j) continue
        const at = crossing(lines[i][s - 1], lines[i][s], lines[j][t - 1], lines[j][t])
        // Two segments can share several squares. Only the one holding the crossing counts it.
        if (!at || key !== `${Math.floor(at.x / CELL)} ${Math.floor(at.y / CELL)}`) continue
        if (!skip(i, j)) count++
      }
    }
  }
  return count
}

/** Where segments cross. Each one includes its start but not its end, so corners count once. */
function crossing(a: Point, b: Point, c: Point, d: Point): Point | null {
  const abx = b.x - a.x
  const aby = b.y - a.y
  const cdx = d.x - c.x
  const cdy = d.y - c.y
  const cross = abx * cdy - aby * cdx
  if (cross === 0) return null
  const t = ((c.x - a.x) * cdy - (c.y - a.y) * cdx) / cross
  const u = ((c.x - a.x) * aby - (c.y - a.y) * abx) / cross
  return t >= 0 && t < 1 && u >= 0 && u < 1 ? { x: a.x + abx * t, y: a.y + aby * t } : null
}
