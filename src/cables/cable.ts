import { arcLength, curveAt, layPath, projectOnSegment, type Vec } from './geometry'
import { FRAME, MAX_PARTICLES, SEGMENT, STUB, SUBSTEP, type Tuning } from './tuning'

/** Where one end of a cable is. `dir` points out of the port, or is null while held by hand. */
export interface End extends Vec {
  dir: Vec | null
}

/** A clip or tie holding the cable at a point. Listed in order from start to end. */
export interface Hold extends Vec {
  id: string
  /** Pulled straight from here to the next hold, with no slack. */
  taut?: boolean
}

interface HoldState extends Hold {
  index: number
  /** True while dragged by hand: go straight there instead of gliding. */
  direct: boolean
}

/** A particle whose position is dictated from outside during a frame. */
interface Anchor {
  index: number
  fromX: number
  fromY: number
  toX: number
  toY: number
}

/**
 * How far an end moves before the cable is 63% of the way back to a clean lay. A nudge keeps the
 * shape you made. Carrying a node across the table leaves its cables tidy behind it.
 */
const TIDY_DISTANCE = 260
/** Share of its length a cable can take in per second. Faster than this looks like stretching. */
const TAKE_IN_RATE = 10
/** How long tidying keeps steering a cable toward a clean lay, and how quickly it gets there, s. */
const TIDY_TIME = 0.4
const TIDY_EASE = 0.08
/** How long a cable stays loose after an end stops moving, s. */
const LOOSE_TIME = 0.1
/** Seconds without outside movement before friction starts ramping up to force rest. */
const RAMP_AFTER = 0.2
/** Seconds with no particle moving before a cable sleeps. */
const SLEEP_AFTER = 0.05
/** Furthest a tight bend is opened in one pass, px. */
const MAX_UNBEND = 0.3
/** Fastest a cable may be moving at the moment it is let go, px/s. */
const MAX_RELEASE_SPEED = 300

const same = (a: Vec, b: Vec) => a.x === b.x && a.y === b.y

/**
 * One cable: a line of particles joined by distance constraints, lying on a table.
 *
 * Particle 0 and n-1 sit on the ports. When an end has a direction, the next particle is held
 * STUB px along it so the cable leaves the port straight. Everything between is free, apart
 * from holds and the grabbed point.
 */
export class Cable {
  n = 0
  x = new Float64Array(0)
  y = new Float64Array(0)
  vx = new Float64Array(0)
  vy = new Float64Array(0)
  /** Rest length of the segment from particle i to i + 1. */
  rest = new Float64Array(0)
  awake = false
  /** Goes up whenever the shape changes, so drawing can tell what to update. */
  version = 0
  start: End
  end: End
  holds: HoldState[] = []
  grab: (Vec & { index: number }) | null = null
  /** Spare length for this cable alone. Null follows the rest of the table. */
  slack: number | null = null

  private px = new Float64Array(0)
  private py = new Float64Array(0)
  private free = new Uint8Array(0)
  /** Change of each rest length per substep during the current frame. */
  private restStep = new Float64Array(0)
  /**
   * 1 while an end is being carried, fading to 0 after. A towed cable slides easily and
   * straightens itself; a cable lying still, or handled directly, grips the table.
   */
  private loose = 0
  /** Seconds of tidying left. */
  private tidying = 0
  private quiet = 0
  private still = 0
  private flip = false
  /** Length each span still has to take in, keyed by what the span starts from. */
  private readonly surplus = new Map<string, number>()
  private safeX = new Float64Array(0)
  private safeY = new Float64Array(0)

  constructor(
    readonly id: string,
    start: End,
    end: End,
    path: readonly Vec[],
    holds: readonly Hold[],
    slack: number,
  ) {
    this.start = { ...start }
    this.end = { ...end }
    this.place(path, holds, slack)
  }

  /** Puts the cable on a path, at rest. With no path it is laid fresh through the holds. */
  place(path: readonly Vec[], holds: readonly Hold[], slack: number): void {
    const points = path.length >= 2 ? path.map((p) => ({ ...p })) : this.fresh(holds, slack)
    points[0] = { x: this.start.x, y: this.start.y }
    points[points.length - 1] = { x: this.end.x, y: this.end.y }
    const x = Float64Array.from(points, (p) => p.x)
    const y = Float64Array.from(points, (p) => p.y)
    this.grab = null
    this.surplus.clear()
    this.loose = 0
    this.tidying = 0
    this.holds = holds.map((h) => ({ ...h, index: 0, direct: false }))
    const zero = new Float64Array(points.length)

    const cuts: number[] = []
    let from = this.start.dir ? along(x, y, STUB) : 0
    const until =
      points.length - 1 - (this.end.dir ? along(x.toReversed(), y.toReversed(), STUB) : 0)
    for (const h of holds) {
      from = Math.min(until - 1e-3, locate(x, y, h, from + 1e-3, until))
      cuts.push(from)
    }
    const placed = this.rebuild(
      { x, y, vx: zero, vy: zero, rest: null, n: points.length },
      cuts,
      true,
    )
    this.holds.forEach((h, i) => {
      h.index = placed[i]
      this.x[h.index] = h.x
      this.y[h.index] = h.y
    })
    this.measureRest()
    this.sleep()
    this.version++
  }

  private fresh(holds: readonly Hold[], slack: number): Vec[] {
    const stops = [this.start, ...holds.map((h) => ({ ...h, dir: null })), this.end]
    const out: Vec[] = [{ x: this.start.x, y: this.start.y }]
    for (let i = 1; i < stops.length; i++) {
      const a = stops[i - 1]
      const b = stops[i]
      const spare = 'taut' in a && a.taut ? 0 : slack
      out.push(...layPath(a, a.dir, b, b.dir, spare).slice(1))
    }
    return out
  }

  wake(): void {
    this.awake = true
    this.quiet = 0
    this.still = 0
  }

  private sleep(): void {
    this.awake = false
    this.vx.fill(0)
    this.vy.fill(0)
    this.safeX = this.x.slice(0, this.n)
    this.safeY = this.y.slice(0, this.n)
  }

  setEnd(which: 0 | 1, end: End): void {
    const old = which === 0 ? this.start : this.end
    const turned = old.dir !== end.dir && !(old.dir && end.dir && same(old.dir, end.dir))
    if (same(old, end) && !turned) return
    const next = { x: end.x, y: end.y, dir: end.dir && { ...end.dir } }
    if (which === 0) this.start = next
    else this.end = next
    this.wake()
  }

  /**
   * Moves the cable as one piece, if its ends and holds all moved by the same amount.
   * Returns false, having done nothing, if they did not.
   */
  carry(start: End, end: End, holds: readonly Hold[]): boolean {
    const dx = start.x - this.start.x
    const dy = start.y - this.start.y
    if ((dx === 0 && dy === 0) || this.grab || holds.length !== this.holds.length) return false
    const along = (from: Vec, to: Vec) =>
      Math.abs(to.x - from.x - dx) < 1e-6 && Math.abs(to.y - from.y - dy) < 1e-6
    const sameWay = (a: Vec | null, b: Vec | null) => a === b || Boolean(a && b && same(a, b))
    if (!along(this.end, end)) return false
    if (!sameWay(this.start.dir, start.dir) || !sameWay(this.end.dir, end.dir)) return false
    if (!holds.every((h, i) => h.id === this.holds[i].id && along(this.holds[i], h))) return false

    for (let i = 0; i < this.n; i++) {
      this.x[i] += dx
      this.y[i] += dy
    }
    this.safeX = this.x.slice(0, this.n)
    this.safeY = this.y.slice(0, this.n)
    this.start = { ...start }
    this.end = { ...end }
    this.holds.forEach((h, i) => {
      h.x = holds[i].x
      h.y = holds[i].y
    })
    this.version++
    return true
  }

  setHolds(holds: readonly Hold[]): void {
    const kept = new Map(this.holds.map((h) => [h.id, h]))
    const unchanged =
      holds.length === this.holds.length &&
      holds.every((h, i) => {
        const old = this.holds[i]
        return old.id === h.id && !old.taut === !h.taut && same(old, h)
      })
    if (unchanged) return
    this.surplus.clear()

    const last = this.n - 1 - (this.end.dir ? 1 : 0)
    const added: number[] = []
    let from = this.start.dir ? 1 : 0
    const next = holds.map((h, i) => {
      const old = kept.get(h.id)
      if (old) {
        from = old.index
        return { ...h, index: old.index, direct: false }
      }
      const after = holds.slice(i + 1).find((other) => kept.has(other.id))
      const until = after ? kept.get(after.id)!.index : last
      from = Math.min(until - 1e-3, locate(this.x, this.y, h, from + 1e-3, until, this.n))
      added.push(from)
      return { ...h, index: -1, direct: false }
    })
    this.holds = next.filter((h) => h.index >= 0)
    const placed = this.remesh(added)
    let k = 0
    this.holds = next.map((h) => {
      if (h.index < 0) return { ...h, index: placed[k++] }
      return this.holds.find((other) => other.id === h.id)!
    })
    this.wake()
  }

  moveHold(id: string, to: Vec): void {
    const hold = this.holds.find((h) => h.id === id)
    if (!hold || same(hold, to)) return
    hold.x = to.x
    hold.y = to.y
    hold.direct = true
    this.wake()
  }

  /** Eases the cable back to a clean lay between its ends and clips. */
  tidy(): void {
    this.tidying = TIDY_TIME
    this.wake()
  }

  /** Takes hold of the cable at particle-space position `at` (index plus fraction). */
  take(at: number): void {
    const low = (this.start.dir ? 1 : 0) + 0.35
    const high = this.n - 1 - (this.end.dir ? 1 : 0) - 0.35
    const [index] = this.remesh([Math.max(low, Math.min(high, at))])
    this.grab = { index, x: this.x[index], y: this.y[index] }
    this.tidying = 0
    this.version++
    this.wake()
  }

  letGo(tuning: Tuning): void {
    if (!this.grab) return
    // The hand may have moved since the last frame. Follow it there first, or a quick flick would
    // leave the cable short of where it was let go.
    const at = this.grab.index
    if (this.grab.x !== this.x[at] || this.grab.y !== this.y[at]) this.advance(FRAME, tuning)
    // Every part is slowed, not only the held one. After a sudden pull the rest is still whipping
    // about and would drag the cable hundreds of px from where it was left.
    for (let i = 0; i < this.n; i++) {
      const speed = Math.hypot(this.vx[i], this.vy[i])
      if (speed <= MAX_RELEASE_SPEED) continue
      this.vx[i] *= MAX_RELEASE_SPEED / speed
      this.vy[i] *= MAX_RELEASE_SPEED / speed
    }
    this.grab = null
    this.loose = Math.max(this.loose, 0.35)
    this.wake()
  }

  /** Runs `steps` substeps. Returns true if the cable came to rest. */
  advance(steps: number, tuning: Tuning): boolean {
    const dt = steps * SUBSTEP
    this.version++
    this.remeshIfUneven()
    const anchors = this.anchors(dt)
    const moving = anchors.some((a) => a.fromX !== a.toX || a.fromY !== a.toY)
    this.quiet = moving || this.tidying > 0 ? 0 : this.quiet + dt
    this.free.fill(1, 0, this.n)
    for (const a of anchors) this.free[a.index] = 0
    const takingIn = this.fitLength(anchors, tuning, dt, steps)
    const ramp = Math.max(0, this.quiet - RAMP_AFTER) * 20
    const friction = tuning.friction * (1 - 0.85 * this.loose) * (1 + ramp * ramp)
    const stiffness = tuning.stiffness * (1 + 11 * this.loose)
    for (let s = 1; s <= steps; s++) {
      this.substep(anchors, s / steps, tuning, stiffness, friction)
    }

    for (const a of anchors) {
      this.vx[a.index] = (a.toX - a.fromX) / dt
      this.vy[a.index] = (a.toY - a.fromY) / dt
    }
    if (!this.finite()) return false

    let anySpeed = moving || takingIn
    for (let i = 0; i < this.n && !anySpeed; i++) anySpeed = this.vx[i] !== 0 || this.vy[i] !== 0
    this.still = anySpeed ? 0 : this.still + dt
    if (this.still < SLEEP_AFTER) return false
    this.remesh([])
    this.measureRest()
    this.sleep()
    return true
  }

  finite(): boolean {
    let sum = 0
    for (let i = 0; i < this.n; i++) sum += this.x[i] + this.y[i] + this.vx[i] + this.vy[i]
    return Number.isFinite(sum)
  }

  /** Puts the cable back on the last shape it rested in, joined to where its ends are now. */
  recover(slack: number): void {
    const path = Array.from(this.safeX, (x, i) => ({ x, y: this.safeY[i] }))
    const usable = path.every((p) => Number.isFinite(p.x + p.y))
    this.place(usable ? path : [], this.holds, slack)
    this.wake()
  }

  /** Particles held in place this frame, with where each starts and finishes. Sorted by index. */
  private anchors(dt: number): Anchor[] {
    const list: Anchor[] = []
    const add = (index: number, toX: number, toY: number) =>
      list.push({ index, fromX: this.x[index], fromY: this.y[index], toX, toY })
    /** Moves a value toward a target without a visible jump, landing exactly on it. */
    const glide = (from: Vec, to: Vec, time: number): Vec => {
      if (Math.hypot(to.x - from.x, to.y - from.y) < 0.05) return to
      const k = 1 - Math.exp(-dt / time)
      return { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k }
    }
    const last = this.n - 1

    add(0, this.start.x, this.start.y)
    if (this.start.dir) this.stub(1, 0, this.start, this.start.dir, glide, add)
    const inner: (() => void)[] = []
    const order: number[] = []
    for (const h of this.holds) {
      order.push(h.index)
      inner.push(() => {
        const at = { x: this.x[h.index], y: this.y[h.index] }
        const to = h.direct ? h : glide(at, h, 0.06)
        add(h.index, to.x, to.y)
      })
    }
    if (this.grab) {
      const g = this.grab
      const slot = order.findIndex((i) => i > g.index)
      inner.splice(slot < 0 ? inner.length : slot, 0, () => add(g.index, g.x, g.y))
    }
    for (const run of inner) run()
    if (this.end.dir) this.stub(last - 1, last, this.end, this.end.dir, glide, add)
    add(last, this.end.x, this.end.y)
    return list
  }

  private stub(
    index: number,
    port: number,
    end: Vec,
    dir: Vec,
    glide: (from: Vec, to: Vec, time: number) => Vec,
    add: (index: number, x: number, y: number) => void,
  ): void {
    const now = { x: this.x[index] - this.x[port], y: this.y[index] - this.y[port] }
    const offset = glide(now, { x: dir.x * STUB, y: dir.y * STUB }, 0.03)
    add(index, end.x + offset.x, end.y + offset.y)
  }

  /**
   * Adjusts rest lengths so a cable is never pulled past its length, and gives back slack it no
   * longer needs once its ends have moved. This is what stops a cable from tethering a node.
   * Returns true while there is still slack to take in.
   */
  private fitLength(anchors: Anchor[], tuning: Tuning, dt: number, steps: number): boolean {
    const last = this.n - 1
    const { start, end } = this
    const inner = anchors.filter(
      (a) => !(start.dir && a.index === 1) && !(end.dir && a.index === last - 1),
    )
    const at = new Map(anchors.map((a) => [a.index, a]))
    let busy = false
    let towed = 0
    this.restStep.fill(0, 0, this.n)

    for (let s = 1; s < inner.length; s++) {
      const a = inner[s - 1]
      const b = inner[s]
      const aDir = a.index === 0 ? start.dir : null
      const bDir = b.index === last ? end.dir : null
      const first = aDir ? 1 : a.index
      const final = bDir ? last - 1 : b.index
      if (aDir) this.rest[0] = STUB
      if (bDir) this.rest[last - 1] = STUB
      let length = 0
      for (let i = first; i < final; i++) length += this.rest[i]
      if (length === 0) continue

      const from = this.holds.find((h) => h.index === a.index)
      const key = from?.id ?? (a.index === 0 ? '' : 'grab')
      const taut = Boolean(from?.taut)
      // Never shorter than the straight line it has to cover. A taut stretch gets nothing extra:
      // over 200 px, a single spare px is enough for a bow of 9 px.
      const p = at.get(first)!
      const q = at.get(final)!
      const chord = Math.hypot(q.toX - p.toX, q.toY - p.toY)
      const least = taut ? chord : 1.004 * chord + 0.5

      let wanted = length
      const slack = taut ? 0 : (this.slack ?? tuning.slack)
      const held = this.grab && (a.index === this.grab.index || b.index === this.grab.index)
      if (held) {
        this.surplus.delete(key)
      } else {
        const travel =
          Math.hypot(a.toX - a.fromX, a.toY - a.fromY) +
          Math.hypot(b.toX - b.fromX, b.toY - b.fromY)
        let surplus = this.surplus.get(key) ?? 0
        if (travel > 0 || this.tidying > 0) {
          const before = natural(a.fromX, a.fromY, aDir, b.fromX, b.fromY, bDir, slack)
          const now = natural(a.toX, a.toY, aDir, b.toX, b.toY, bDir, slack)
          const stubs = (aDir ? STUB : 0) + (bDir ? STUB : 0)
          const extra = length - surplus + stubs - before
          // Travel only takes slack in. Tidying also pays it out, up to what a fresh lay has.
          const spare = this.tidying > 0 ? extra : Math.max(0, extra)
          const tidied =
            1 - Math.exp(-travel / TIDY_DISTANCE - (this.tidying > 0 || taut ? dt / TIDY_EASE : 0))
          surplus += before - now + spare * (taut ? 1 : tidied)
          towed = Math.max(towed, this.tidying > 0 ? Number.POSITIVE_INFINITY : travel / dt)
          this.easeTowardLay(a, aDir, b, bDir, first, final, slack, tidied)
        }
        const change = surplus > 0 ? Math.min(surplus, length * TAKE_IN_RATE * dt) : surplus
        wanted = length - change
        surplus -= change
        if (surplus > 0.25 && wanted > least) {
          this.surplus.set(key, surplus)
          busy = true
        } else {
          this.surplus.delete(key)
        }
      }

      const change = (Math.max(wanted, least) / length - 1) / steps
      if (change !== 0) for (let i = first; i < final; i++) this.restStep[i] = this.rest[i] * change
    }
    this.loose = Math.max(this.loose * Math.exp(-dt / LOOSE_TIME), Math.min(1, towed / 200))
    this.tidying = Math.max(0, this.tidying - dt)
    return busy || this.tidying > 0
  }

  /** Moves the particles of one span part of the way toward a freshly laid cable. */
  private easeTowardLay(
    a: Anchor,
    aDir: Vec | null,
    b: Anchor,
    bDir: Vec | null,
    first: number,
    final: number,
    slack: number,
    amount: number,
  ): void {
    // Aim for where the ends are at the start of the frame; the substeps carry it the rest.
    const lay = layPath({ x: a.fromX, y: a.fromY }, aDir, { x: b.fromX, y: b.fromY }, bDir, slack)
    const total = arcLength(lay)
    let along = aDir ? STUB : 0
    let length = along + (bDir ? STUB : 0)
    for (let i = first; i < final; i++) length += this.rest[i]
    let k = 1
    let walked = 0
    for (let i = first + 1; i < final; i++) {
      along += this.rest[i - 1]
      const target = (along / length) * total
      let step = Math.hypot(lay[k].x - lay[k - 1].x, lay[k].y - lay[k - 1].y)
      while (k < lay.length - 1 && walked + step < target) {
        walked += step
        k++
        step = Math.hypot(lay[k].x - lay[k - 1].x, lay[k].y - lay[k - 1].y)
      }
      const t = step > 0 ? Math.min(1, (target - walked) / step) : 0
      const x = lay[k - 1].x + (lay[k].x - lay[k - 1].x) * t
      const y = lay[k - 1].y + (lay[k].y - lay[k - 1].y) * t
      this.x[i] += (x - this.x[i]) * amount
      this.y[i] += (y - this.y[i]) * amount
    }
  }

  private substep(
    anchors: Anchor[],
    t: number,
    tuning: Tuning,
    stiffness: number,
    friction: number,
  ): void {
    const { x, y, vx, vy, px, py, rest, restStep, free, n } = this
    const h = SUBSTEP
    const damp = Math.exp(-tuning.drag * h)
    for (let i = 0; i < n; i++) {
      rest[i] += restStep[i]
      px[i] = x[i]
      py[i] = y[i]
      if (free[i]) {
        x[i] += vx[i] * damp * h
        y[i] += vy[i] * damp * h
      }
    }
    for (const a of anchors) {
      x[a.index] = a.fromX + (a.toX - a.fromX) * t
      y[a.index] = a.fromY + (a.toY - a.fromY) * t
    }

    const compliance = 1 / (stiffness * h * h + 1e-12)
    for (let k = 0; k < tuning.iterations; k++) {
      this.limitReach(anchors)
      // Bends before lengths: the middle particle moves toward the line between its neighbours and they
      // move the other way. That straightens a bend while hardly changing the cable's length.
      for (let i = 1; i < n - 1; i++) {
        const a = rest[i - 1]
        const b = rest[i]
        const t = a / (a + b || 1)
        const w = free[i] + free[i - 1] * (1 - t) * (1 - t) + free[i + 1] * t * t
        if (w === 0) continue
        const dx = x[i - 1] + (x[i + 1] - x[i - 1]) * t - x[i]
        const dy = y[i - 1] + (y[i + 1] - y[i - 1]) * t - y[i]
        const sag = Math.sqrt(dx * dx + dy * dy)
        if (sag < 1e-9) continue
        // Soft: every bend would like to be straighter.
        let move = sag / (w + compliance)
        // Firm: no bend stays tighter than minRadius. Eased in, so folds open without a kick.
        const most = (a * b) / (2 * tuning.minRadius)
        if (sag > most) move = Math.max(move, Math.min(MAX_UNBEND, (sag - most) / w))
        const ux = (dx / sag) * move
        const uy = (dy / sag) * move
        if (free[i]) {
          x[i] += ux
          y[i] += uy
        }
        if (free[i - 1]) {
          x[i - 1] -= ux * (1 - t)
          y[i - 1] -= uy * (1 - t)
        }
        if (free[i + 1]) {
          x[i + 1] -= ux * t
          y[i + 1] -= uy * t
        }
      }
      // Sweeping alternately from each end keeps the shape from leaning one way.
      this.flip = !this.flip
      for (let j = 0; j < n - 1; j++) {
        const i = this.flip ? j : n - 2 - j
        const w = free[i] + free[i + 1]
        if (w === 0) continue
        const dx = x[i + 1] - x[i]
        const dy = y[i + 1] - y[i]
        const d = Math.sqrt(dx * dx + dy * dy)
        if (d < 1e-9) continue
        const c = (d - rest[i]) / (d * w)
        if (free[i]) {
          x[i] += dx * c
          y[i] += dy * c
        }
        if (free[i + 1]) {
          x[i + 1] -= dx * c
          y[i + 1] -= dy * c
        }
      }
    }

    // Friction last. A particle that barely moved goes back exactly, so the cable truly stops.
    const slip = friction * h * h
    for (let i = 0; i < n; i++) {
      if (!free[i]) continue
      const dx = x[i] - px[i]
      const dy = y[i] - py[i]
      const d = Math.sqrt(dx * dx + dy * dy)
      if (d <= slip) {
        x[i] = px[i]
        y[i] = py[i]
        vx[i] = 0
        vy[i] = 0
      } else {
        const keep = 1 - slip / d
        x[i] = px[i] + dx * keep
        y[i] = py[i] + dy * keep
        vx[i] = (dx * keep) / h
        vy[i] = (dy * keep) / h
      }
    }
  }

  /** No particle may be further from a held point than the cable between them is long. */
  private limitReach(anchors: Anchor[]): void {
    const { x, y, rest } = this
    for (let s = 1; s < anchors.length; s++) {
      const a = anchors[s - 1].index
      const b = anchors[s].index
      let reach = 0
      for (let i = a + 1; i < b; i++) {
        reach += rest[i - 1]
        this.pullWithin(i, x[a], y[a], reach)
      }
      reach = 0
      for (let i = b - 1; i > a; i--) {
        reach += rest[i]
        this.pullWithin(i, x[b], y[b], reach)
      }
    }
  }

  private pullWithin(i: number, ax: number, ay: number, reach: number): void {
    const dx = this.x[i] - ax
    const dy = this.y[i] - ay
    const d2 = dx * dx + dy * dy
    if (d2 <= reach * reach) return
    const k = reach / Math.sqrt(d2)
    this.x[i] = ax + dx * k
    this.y[i] = ay + dy * k
  }

  /** Rest lengths match the current shape exactly, so a resting cable has nothing to correct. */
  private measureRest(): void {
    for (let i = 0; i < this.n - 1; i++) {
      this.rest[i] = Math.hypot(this.x[i + 1] - this.x[i], this.y[i + 1] - this.y[i])
    }
  }

  /** Respaces particles once paying out or taking in has made segments far too long or short. */
  private remeshIfUneven(): void {
    let total = 0
    for (let i = 0; i < this.n - 1; i++) total += this.rest[i]
    const ideal = Math.min(MAX_PARTICLES, Math.max(6, total / SEGMENT))
    if (this.n > ideal * 1.9 || this.n < ideal * 0.55) this.remesh([])
  }

  /** Respaces particles along the current shape. Returns where each extra cut ended up. */
  private remesh(extra: number[]): number[] {
    const source = {
      x: this.x.slice(0, this.n),
      y: this.y.slice(0, this.n),
      vx: this.vx.slice(0, this.n),
      vy: this.vy.slice(0, this.n),
      rest: this.rest.slice(0, this.n),
      n: this.n,
    }
    const own = [...this.holds.map((h) => h.index), ...(this.grab ? [this.grab.index] : [])]
    const placed = this.rebuild(source, [...own, ...extra], false)
    this.holds.forEach((h, i) => {
      h.index = placed[i]
    })
    if (this.grab) this.grab.index = placed[this.holds.length]
    return placed.slice(own.length)
  }

  /**
   * Lays new particles along the curve of `source`, with one exactly at each cut.
   * Cuts are positions in the source, index plus fraction. Returns their new indices.
   */
  private rebuild(source: Source, cuts: number[], raw: boolean): number[] {
    const end = source.n - 1
    const stops = cuts.map((u, i) => ({ u, i })).sort((a, b) => a.u - b.u)
    const marks: { u: number; cut: number; stub: boolean }[] = [{ u: 0, cut: -1, stub: false }]
    if (this.start.dir) {
      marks.push({ u: raw ? along(source.x, source.y, STUB) : 1, cut: -1, stub: true })
    }
    for (const s of stops) marks.push({ u: s.u, cut: s.i, stub: false })
    if (this.end.dir) {
      const back = raw ? along(source.x.toReversed(), source.y.toReversed(), STUB) : 1
      marks.push({ u: end - back, cut: -1, stub: false })
    }
    marks.push({ u: end, cut: -1, stub: Boolean(this.end.dir) })

    const spans = marks.slice(1).map((m, i) => trace(source, marks[i].u, Math.max(m.u, marks[i].u)))
    const total = spans.reduce((sum, s) => sum + s.length, 0)
    const spacing = Math.max(SEGMENT, total / (MAX_PARTICLES - 1))
    const counts = spans.map((s, i) =>
      marks[i + 1].stub ? 1 : Math.max(2, Math.round(s.length / spacing)),
    )
    const n = counts.reduce((sum, c) => sum + c, 1)
    this.reserve(n)
    this.n = n

    const placed = new Array<number>(cuts.length).fill(0)
    let k = 0
    const put = (p: Sample) => {
      this.x[k] = p.x
      this.y[k] = p.y
      this.vx[k] = p.vx
      this.vy[k] = p.vy
      k++
    }
    put(spans[0].at(0))
    spans.forEach((span, i) => {
      const count = counts[i]
      for (let j = 1; j <= count; j++) {
        this.rest[k - 1] = span.rest / count
        put(span.at((span.length * j) / count))
      }
      const cut = marks[i + 1].cut
      if (cut >= 0) placed[cut] = k - 1
    })
    if (raw) {
      const { start, end: finish } = this
      if (start.dir) {
        this.x[1] = start.x + start.dir.x * STUB
        this.y[1] = start.y + start.dir.y * STUB
      }
      if (finish.dir) {
        this.x[n - 2] = finish.x + finish.dir.x * STUB
        this.y[n - 2] = finish.y + finish.dir.y * STUB
      }
    }
    return placed
  }

  private reserve(n: number): void {
    if (this.x.length >= n) return
    const size = Math.max(64, n * 2)
    const grow = (a: Float64Array) => {
      const b = new Float64Array(size)
      b.set(a)
      return b
    }
    this.x = grow(this.x)
    this.y = grow(this.y)
    this.vx = grow(this.vx)
    this.vy = grow(this.vy)
    this.px = grow(this.px)
    this.py = grow(this.py)
    this.rest = grow(this.rest)
    this.restStep = grow(this.restStep)
    this.free = new Uint8Array(size)
  }
}

interface Source {
  x: Float64Array
  y: Float64Array
  vx: Float64Array
  vy: Float64Array
  rest: Float64Array | null
  n: number
}

interface Sample extends Vec {
  vx: number
  vy: number
}

const CURVE_STEPS = 6

/** Measures the curve between two positions, and can return the point at any distance along it. */
function trace(source: Source, from: number, to: number) {
  const { x, y, vx, vy, rest, n } = source
  const point = (u: number): Sample => {
    const i = Math.min(n - 2, Math.floor(u))
    const t = u - i
    const p = curveAt(x, y, n, i, t, { x: 0, y: 0 })
    return { ...p, vx: vx[i] + (vx[i + 1] - vx[i]) * t, vy: vy[i] + (vy[i + 1] - vy[i]) * t }
  }
  const us: number[] = [from]
  for (let i = Math.floor(from); i < to; i++) {
    for (let s = 1; s <= CURVE_STEPS; s++) {
      const u = i + s / CURVE_STEPS
      if (u > from && u < to) us.push(u)
    }
  }
  us.push(to)
  const points = us.map(point)
  const walked = [0]
  for (let i = 1; i < points.length; i++) {
    const step = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y)
    walked.push(walked[i - 1] + step)
  }
  const length = walked[walked.length - 1]

  let restLength = length
  if (rest) {
    restLength = 0
    for (let i = Math.floor(from); i < to && i < n - 1; i++) {
      restLength += rest[i] * (Math.min(to, i + 1) - Math.max(from, i))
    }
  }

  return {
    length,
    rest: restLength,
    at(distance: number): Sample {
      if (distance <= 0) return points[0]
      if (distance >= length) return points[points.length - 1]
      let i = 1
      while (walked[i] < distance) i++
      const t = (distance - walked[i - 1]) / (walked[i] - walked[i - 1])
      return point(us[i - 1] + (us[i] - us[i - 1]) * t)
    },
  }
}

/** Position, index plus fraction, reached after walking `distance` from the first point. */
function along(x: Float64Array, y: Float64Array, distance: number): number {
  let walked = 0
  for (let i = 0; i < x.length - 1; i++) {
    const step = Math.hypot(x[i + 1] - x[i], y[i + 1] - y[i])
    if (walked + step >= distance) return i + (distance - walked) / step
    walked += step
  }
  return (x.length - 1) / 3
}

/** Position on the curve closest to `p`, searching only between `from` and `to`. */
export function locate(
  x: ArrayLike<number>,
  y: ArrayLike<number>,
  p: Vec,
  from: number,
  to: number,
  n = x.length,
): number {
  let best = Number.POSITIVE_INFINITY
  let at = (from + to) / 2
  const a = { x: 0, y: 0 }
  const b = { x: 0, y: 0 }
  for (let i = Math.max(0, Math.floor(from)); i < Math.min(n - 1, to); i++) {
    curveAt(x, y, n, i, 0, a)
    for (let s = 1; s <= CURVE_STEPS; s++) {
      curveAt(x, y, n, i, s / CURVE_STEPS, b)
      const t = projectOnSegment(p, a.x, a.y, b.x, b.y)
      const u = i + (s - 1 + t) / CURVE_STEPS
      const d = Math.hypot(a.x + (b.x - a.x) * t - p.x, a.y + (b.y - a.y) * t - p.y)
      if (d < best && u >= from && u <= to) {
        best = d
        at = u
      }
      a.x = b.x
      a.y = b.y
    }
  }
  return at
}

/** Length a freshly laid cable would have between two points. */
function natural(
  ax: number,
  ay: number,
  aDir: Vec | null,
  bx: number,
  by: number,
  bDir: Vec | null,
  slack: number,
): number {
  return arcLength(layPath({ x: ax, y: ay }, aDir, { x: bx, y: by }, bDir, slack, 12))
}
