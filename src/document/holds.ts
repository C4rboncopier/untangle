import { portPoint } from './layout'
import { bundleOf } from './ops'
import { findPort } from './rules'
import type { Bundle, Doc, End, Id, Point } from './types'

/** Distance between neighbouring cables in a bundle, px. */
export const LANE = 9
/** How far a cable runs straight on either side of the outer ties, px. */
const LEAD = 22
/** Bundles longer than this get a tie near each end instead of one in the middle. */
const TRUNK_LENGTH = 260

export interface HoldPoint extends Point {
  id: Id
  /** The stretch from here to the next hold runs straight, so bundled cables stay side by side. */
  taut: boolean
}

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

export function endPoint(doc: Doc, end: End): (Point & { dir: Point }) | null {
  const port = findPort(doc, end)
  return port ? portPoint(doc.nodes[end.nodeId], port) : null
}

/**
 * Every point a cable must pass through, clips and ties together, in order from its start.
 * A tie also sets the cable's direction, so cables turn before the bundle and not inside it.
 */
export function holdsFor(doc: Doc, connectionId: Id): HoldPoint[] {
  const c = doc.connections[connectionId]
  const from = endPoint(doc, c.from)
  const to = endPoint(doc, c.to)
  const clips = c.cable.clips.map((k) => ({ id: k.id, x: k.x, y: k.y, taut: false }))
  const owner = bundleOf(doc, connectionId)
  if (!owner || !from || !to) return clips
  const ties = lanePoints(owner, connectionId)

  // Ties are shared, so their place among this cable's own clips is not stored. The shortest
  // way through all of them is the one that doesn't double back.
  let best = clips
  let shortest = Number.POSITIVE_INFINITY
  for (const way of [ties, ties.toReversed()]) {
    const run = way.map((t, i) => ({ ...t, taut: i < way.length - 1 }))
    for (let i = 0; i <= clips.length; i++) {
      const route = [...clips.slice(0, i), ...run, ...clips.slice(i)]
      let length = distance(from, route[0]) + distance(route[route.length - 1], to)
      for (let k = 1; k < route.length; k++) length += distance(route[k - 1], route[k])
      if (length < shortest) {
        shortest = length
        best = route
      }
    }
  }
  return best
}

function lanePoints(b: Bundle, connectionId: Id): HoldPoint[] {
  const offset = (b.members.indexOf(connectionId) - (b.members.length - 1) / 2) * LANE
  const place = (id: Id, t: Bundle['ties'][number], along: number): HoldPoint => ({
    id,
    taut: false,
    x: t.x - Math.sin(t.angle) * offset + Math.cos(t.angle) * along,
    y: t.y + Math.cos(t.angle) * offset + Math.sin(t.angle) * along,
  })
  const first = b.ties[0]
  const last = b.ties[b.ties.length - 1]
  return [
    place(`${first.id}<`, first, -LEAD),
    ...b.ties.map((t) => place(t.id, t, 0)),
    place(`${last.id}>`, last, LEAD),
  ]
}

/** Orders cables across a bundle by where their ends lie, so they fan out without crossing. */
export function laneOrder(doc: Doc, ids: readonly Id[], angle: number): Id[] {
  const across = (id: Id) => {
    const c = doc.connections[id]
    const ends = [endPoint(doc, c.from), endPoint(doc, c.to)].filter((p) => p !== null)
    const sum = ends.reduce((s, p) => s - p.x * Math.sin(angle) + p.y * Math.cos(angle), 0)
    return sum / Math.max(1, ends.length)
  }
  return ids
    .map((id) => ({ id, at: across(id) }))
    .sort((a, b) => a.at - b.at)
    .map((e) => e.id)
}

/** Where to tie a set of cables together, given their current shapes. */
export function trunkTies(shapes: readonly Point[][]): (Point & { angle: number })[] {
  const [first] = shapes
  // Cables can be stored either way round. Turn them all to run the same way as the first.
  const runs = shapes.map((s) => {
    const same = distance(s[0], first[0]) + distance(s[s.length - 1], first[first.length - 1])
    const turned = distance(s[s.length - 1], first[0]) + distance(s[0], first[first.length - 1])
    return turned < same ? s.toReversed() : s
  })
  const middle = (t: number): Point => {
    const points = runs.map((r) => pointAlong(r, t))
    return {
      x: points.reduce((s, p) => s + p.x, 0) / points.length,
      y: points.reduce((s, p) => s + p.y, 0) / points.length,
    }
  }
  const a = middle(0.33)
  const b = middle(0.67)
  const angle = Math.atan2(b.y - a.y, b.x - a.x)
  const length = runs.reduce((s, r) => s + lengthOf(r), 0) / runs.length
  if (length < TRUNK_LENGTH) return [{ ...middle(0.5), angle }]
  return [
    { ...a, angle },
    { ...b, angle },
  ]
}

function lengthOf(line: readonly Point[]): number {
  let sum = 0
  for (let i = 1; i < line.length; i++) sum += distance(line[i - 1], line[i])
  return sum
}

export function pointAlong(line: readonly Point[], t: number): Point {
  let left = lengthOf(line) * t
  for (let i = 1; i < line.length; i++) {
    const step = distance(line[i - 1], line[i])
    if (left <= step && step > 0) {
      const k = left / step
      return {
        x: line[i - 1].x + (line[i].x - line[i - 1].x) * k,
        y: line[i - 1].y + (line[i].y - line[i - 1].y) * k,
      }
    }
    left -= step
  }
  return line[line.length - 1]
}
