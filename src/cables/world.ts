import { Cable, type End, type Hold, locate } from './cable'
import { curveAt, simplify, type Vec } from './geometry'
import { MAX_FRAME, SUBSTEP, type Tuning } from './tuning'

export interface CableSpec {
  id: string
  start: End
  end: End
  /** Saved shape. Empty means lay it fresh. */
  path: readonly Vec[]
  holds?: readonly Hold[]
  /** Spare length for this cable alone. */
  slack?: number | null
}

export interface Hit {
  id: string
  distance: number
  /** Position along the cable: particle index plus fraction. */
  at: number
  point: Vec
}

/** Most points kept when a cable's shape is saved. */
export const PATH_POINTS = 24
const GRAB_REACH = 20

/** Every cable on the table. Owns time stepping, sleeping, grabbing and hit testing. */
export class CableWorld {
  /** Called once for each cable that has just come to rest. */
  onRest: (id: string) => void = () => {}
  private readonly cables = new Map<string, Cable>()
  private carried = 0
  private held: { id: string; offsetX: number; offsetY: number } | null = null
  private warned = false

  constructor(public tuning: Tuning) {}

  add(spec: CableSpec): void {
    this.remove(spec.id)
    const { id, start, end, path, holds = [], slack = null } = spec
    const cable = new Cable(id, start, end, path, holds, slack ?? this.tuning.slack)
    cable.slack = slack
    this.cables.set(id, cable)
  }

  remove(id: string): void {
    if (this.held?.id === id) this.held = null
    this.cables.delete(id)
  }

  get(id: string): Cable | undefined {
    return this.cables.get(id)
  }

  ids(): IterableIterator<string> {
    return this.cables.keys()
  }

  get awakeCount(): number {
    let count = 0
    for (const c of this.cables.values()) if (c.awake) count++
    return count
  }

  wake(id: string): void {
    this.cables.get(id)?.wake()
  }

  end(id: string, which: 0 | 1): End {
    const c = this.cables.get(id)!
    return which === 0 ? c.start : c.end
  }

  setEnd(id: string, which: 0 | 1, end: End): void {
    this.cables.get(id)?.setEnd(which, end)
  }

  /** Moves a cable as one piece when its ends and holds all moved equally. */
  carry(id: string, start: End, end: End, holds: readonly Hold[]): boolean {
    return this.cables.get(id)?.carry(start, end, holds) ?? false
  }

  setHolds(id: string, holds: readonly Hold[]): void {
    this.cables.get(id)?.setHolds(holds)
  }

  /** Gives one cable its own slack. Null goes back to the table's. */
  setSlack(id: string, slack: number | null): void {
    const cable = this.cables.get(id)
    if (cable) cable.slack = slack
  }

  moveHold(id: string, holdId: string, to: Vec): void {
    this.cables.get(id)?.moveHold(holdId, to)
  }

  /** Eases a cable back to a clean lay between its ends and clips. */
  tidy(id: string): void {
    this.cables.get(id)?.tidy()
  }

  /** Puts a cable straight onto a saved shape, at rest. */
  place(id: string, path: readonly Vec[], holds: readonly Hold[] = []): void {
    if (this.held?.id === id) this.held = null
    const cable = this.cables.get(id)
    cable?.place(path, holds, cable.slack ?? this.tuning.slack)
  }

  /** Takes hold of a cable near `point`. Returns false when the cable is out of reach. */
  grab(id: string, point: Vec, reach = GRAB_REACH): boolean {
    const cable = this.cables.get(id)
    const hit = cable && this.hit(cable, point)
    if (!cable || !hit || hit.distance > reach) return false
    this.release()
    cable.take(hit.at)
    this.held = { id, offsetX: cable.grab!.x - point.x, offsetY: cable.grab!.y - point.y }
    return true
  }

  moveGrab(point: Vec): void {
    const cable = this.held && this.cables.get(this.held.id)
    if (!this.held || !cable?.grab) return
    const x = point.x + this.held.offsetX
    const y = point.y + this.held.offsetY
    if (x === cable.grab.x && y === cable.grab.y) return
    cable.grab.x = x
    cable.grab.y = y
    cable.wake()
  }

  release(): void {
    if (this.held) this.cables.get(this.held.id)?.letGo(this.tuning)
    this.held = null
  }

  get grabbedId(): string | null {
    return this.held?.id ?? null
  }

  grabbedPoint(): Vec | null {
    const cable = this.held && this.cables.get(this.held.id)
    if (!cable?.grab) return null
    return { x: cable.x[cable.grab.index], y: cable.y[cable.grab.index] }
  }

  /** Advances time by one drawn frame. Returns how many cables needed simulating. */
  step(dt: number): number {
    this.carried += Math.min(dt, MAX_FRAME)
    // The tiny allowance keeps rounding from turning 8 substeps into 7.
    const steps = Math.floor(this.carried / SUBSTEP + 1e-6)
    this.carried = Math.max(0, this.carried - steps * SUBSTEP)
    if (steps === 0) return 0
    let simulated = 0
    const rested: string[] = []
    for (const cable of this.cables.values()) {
      if (!cable.awake) continue
      simulated++
      if (cable.advance(steps, this.tuning)) rested.push(cable.id)
      else if (!cable.finite()) this.repair(cable)
    }
    for (const id of rested) this.onRest(id)
    return simulated
  }

  private repair(cable: Cable): void {
    if (!this.warned) {
      this.warned = true
      console.warn(`Cable ${cable.id} had invalid positions and was reset to its last shape.`)
    }
    if (this.held?.id === cable.id) this.held = null
    cable.recover(cable.slack ?? this.tuning.slack)
  }

  /** The drawn curve as points. */
  curve(id: string, samples = 4): Vec[] {
    const c = this.cables.get(id)
    if (!c) return []
    const out: Vec[] = []
    for (let i = 0; i < c.n - 1; i++) {
      for (let s = 0; s < samples; s++) {
        out.push(curveAt(c.x, c.y, c.n, i, s / samples, { x: 0, y: 0 }))
      }
    }
    out.push({ x: c.x[c.n - 1], y: c.y[c.n - 1] })
    return out
  }

  /** Compact version of the current shape, for saving. */
  path(id: string): Vec[] {
    return simplify(this.curve(id, 3), PATH_POINTS).map((p) => ({
      x: Math.round(p.x * 100) / 100,
      y: Math.round(p.y * 100) / 100,
    }))
  }

  /** Closest cable to a point, within `reach`. */
  nearest(point: Vec, reach: number): Hit | null {
    let best: Hit | null = null
    for (const cable of this.cables.values()) {
      if (!within(cable, point, best ? best.distance : reach)) continue
      const hit = this.hit(cable, point)
      if (hit.distance <= reach && (!best || hit.distance < best.distance)) best = hit
    }
    return best
  }

  /** Closest point on one cable. */
  nearestOn(id: string, point: Vec): Hit | null {
    const cable = this.cables.get(id)
    return cable ? this.hit(cable, point) : null
  }

  private hit(cable: Cable, point: Vec): Hit {
    const at = locate(cable.x, cable.y, point, 0, cable.n - 1, cable.n)
    const i = Math.min(cable.n - 2, Math.floor(at))
    const p = curveAt(cable.x, cable.y, cable.n, i, at - i, { x: 0, y: 0 })
    return { id: cable.id, at, point: p, distance: Math.hypot(p.x - point.x, p.y - point.y) }
  }
}

/** Cheap check that a point is anywhere near a cable. The margin allows for curve overshoot. */
function within(cable: Cable, p: Vec, reach: number): boolean {
  const margin = reach + 12
  let left = Number.POSITIVE_INFINITY
  let right = Number.NEGATIVE_INFINITY
  let top = Number.POSITIVE_INFINITY
  let bottom = Number.NEGATIVE_INFINITY
  for (let i = 0; i < cable.n; i++) {
    left = Math.min(left, cable.x[i])
    right = Math.max(right, cable.x[i])
    top = Math.min(top, cable.y[i])
    bottom = Math.max(bottom, cable.y[i])
  }
  return (
    p.x >= left - margin && p.x <= right + margin && p.y >= top - margin && p.y <= bottom + margin
  )
}
