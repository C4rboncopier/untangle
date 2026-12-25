import type { Bounds } from '../document/layout'
import type { Point } from '../document/types'

/** How close a plug must come before a port draws it in, screen px. */
export const SNAP_DISTANCE = 28
/** Distance at which a plug is fully seated, screen px. */
const SEATED = 9

/** How far a port draws a plug toward itself: 0 for not at all, 1 for seated. */
export function magnet(plug: Point, port: Point, zoom: number): number {
  const gap = Math.hypot(port.x - plug.x, port.y - plug.y) * zoom
  const t = Math.min(1, Math.max(0, (SNAP_DISTANCE - gap) / (SNAP_DISTANCE - SEATED)))
  return t * t * (3 - 2 * t)
}

export interface Guide {
  /** 'x' for a vertical line at x = `at`, 'y' for a horizontal one. */
  axis: 'x' | 'y'
  at: number
  from: number
  to: number
}

export interface Snap {
  dx: number
  dy: number
  guides: Guide[]
}

/** Nudges a moving box onto the edges and centers of others, or else onto the grid. */
export function snapBox(
  box: Bounds,
  others: readonly Bounds[],
  { reach, grid }: { reach: number; grid: number | null },
): Snap {
  const x = alignAxis(box.x, box.w, others, (o) => [o.x, o.w], reach)
  const y = alignAxis(box.y, box.h, others, (o) => [o.y, o.h], reach)
  const dx = x ? x.shift : toGrid(box.x, grid)
  const dy = y ? y.shift : toGrid(box.y, grid)
  const guides: Guide[] = []
  if (x) guides.push({ axis: 'x', at: x.at, ...span(box.y + dy, box.h, x.with.y, x.with.h) })
  if (y) guides.push({ axis: 'y', at: y.at, ...span(box.x + dx, box.w, y.with.x, y.with.w) })
  return { dx, dy, guides }
}

function alignAxis(
  start: number,
  size: number,
  others: readonly Bounds[],
  read: (o: Bounds) => [number, number],
  reach: number,
): { shift: number; at: number; with: Bounds } | null {
  let best: { shift: number; at: number; with: Bounds } | null = null
  for (const other of others) {
    const [s, w] = read(other)
    const pairs = [
      [start, s],
      [start + size / 2, s + w / 2],
      [start + size, s + w],
      [start, s + w],
      [start + size, s],
    ]
    for (const [mine, theirs] of pairs) {
      const shift = theirs - mine
      if (Math.abs(shift) > reach || (best && Math.abs(shift) >= Math.abs(best.shift))) continue
      best = { shift, at: theirs, with: other }
    }
  }
  return best
}

const toGrid = (v: number, grid: number | null) => (grid ? Math.round(v / grid) * grid - v : 0)

const span = (a: number, aSize: number, b: number, bSize: number) => ({
  from: Math.min(a, b),
  to: Math.max(a + aSize, b + bSize),
})
