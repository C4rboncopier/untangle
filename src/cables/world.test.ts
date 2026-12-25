import { afterEach, describe, expect, test, vi } from 'vitest'
import { arcLength, distanceToPolyline, layPath, type Vec } from './geometry'
import { defaultTuning } from './tuning'
import { CableWorld, PATH_POINTS } from './world'

const right = { x: 1, y: 0 }
const left = { x: -1, y: 0 }
const A = { x: 0, y: 0 }
const B = { x: 320, y: 60 }

function makeWorld() {
  const world = new CableWorld({ ...defaultTuning })
  world.add({
    id: 'c',
    start: { ...A, dir: right },
    end: { ...B, dir: left },
    path: layPath(A, right, B, left, defaultTuning.slack),
  })
  return world
}

/** A point on the cable, halfway along what is drawn. */
function middle(world: CableWorld, id = 'c'): Vec {
  const curve = world.curve(id, 4)
  return curve[Math.floor(curve.length / 2)]
}

/** Largest relative segment stretch in a cable right now. */
function stretch(world: CableWorld, id = 'c') {
  const c = world.get(id)!
  let worst = 0
  for (let i = 0; i < c.n - 1; i++) {
    const d = Math.hypot(c.x[i + 1] - c.x[i], c.y[i + 1] - c.y[i])
    worst = Math.max(worst, d / c.rest[i] - 1)
  }
  return worst
}

/** Advances time until the cable sleeps. Returns seconds taken, or Infinity after 5 s. */
function settle(world: CableWorld, hz = 60, id = 'c') {
  for (let f = 0; f < hz * 5; f++) {
    if (!world.get(id)!.awake) return f / hz
    world.step(1 / hz)
  }
  return Number.POSITIVE_INFINITY
}

/** Swings the far end in a circle, easing in and out so there are no jumps. */
function swingEnd(world: CableWorld, speed: number, seconds: number, onFrame: () => void) {
  const r = 150
  const ease = (t: number) => {
    const c = Math.max(0, Math.min(1, t))
    return c * c * (3 - 2 * c)
  }
  let angle = 0
  for (let f = 1; f <= seconds * 60; f++) {
    const t = f / 60
    const amount = ease(t / 0.3) * ease((seconds - t) / 0.3)
    angle += (amount * speed) / r / 60
    const end = { x: B.x - r + r * Math.cos(angle), y: B.y + r * Math.sin(angle) }
    world.setEnd('c', 1, { ...end, dir: left })
    world.step(1 / 60)
    onFrame()
  }
}

afterEach(() => vi.restoreAllMocks())

describe('a cable at rest', () => {
  test('is asleep when loaded and does not move', () => {
    const world = makeWorld()
    const c = world.get('c')!
    expect(c.awake).toBe(false)
    const before = [...c.x.slice(0, c.n), ...c.y.slice(0, c.n)]
    for (let i = 0; i < 120; i++) world.step(1 / 60)
    expect([...c.x.slice(0, c.n), ...c.y.slice(0, c.n)]).toEqual(before)
  })

  test('does no simulation work while everything sleeps', () => {
    const world = makeWorld()
    expect(world.step(1 / 60)).toBe(0)
  })

  test('saved path loads back to the same shape', () => {
    const world = makeWorld()
    world.grab('c', middle(world))
    world.moveGrab({ x: 180, y: 170 })
    for (let i = 0; i < 30; i++) world.step(1 / 60)
    world.release()
    settle(world)
    const saved = world.path('c')
    expect(saved.length).toBeLessThanOrEqual(PATH_POINTS)

    const again = new CableWorld({ ...defaultTuning })
    again.add({ id: 'c', start: { ...A, dir: right }, end: { ...B, dir: left }, path: saved })
    const shown = world.curve('c', 4)
    const reloaded = again.curve('c', 4)
    const worst = Math.max(...shown.map((p) => distanceToPolyline(p, reloaded)))
    expect(worst).toBeLessThan(2.5)
  })
})

describe('ends', () => {
  test('never separate from their ports, however violent the movement', () => {
    const world = makeWorld()
    const c = world.get('c')!
    let worst = 0
    swingEnd(world, 2700, 2, () => {
      const e = world.end('c', 1)
      worst = Math.max(worst, Math.hypot(c.x[c.n - 1] - e.x, c.y[c.n - 1] - e.y))
      worst = Math.max(worst, Math.hypot(c.x[0] - A.x, c.y[0] - A.y))
    })
    expect(worst).toBeLessThan(1e-9)
  })

  test('stretch stays under 5% in a normal drag', () => {
    const world = makeWorld()
    let worst = 0
    swingEnd(world, 900, 2.5, () => {
      worst = Math.max(worst, stretch(world))
    })
    expect(worst).toBeLessThan(0.05)
  })

  test('stretch stays under 15% in a violent drag', () => {
    const world = makeWorld()
    let worst = 0
    swingEnd(world, 2700, 2.5, () => {
      worst = Math.max(worst, stretch(world))
    })
    expect(worst).toBeLessThan(0.15)
  })

  test('cable pays out when an end moves far away, and takes slack back when it returns', () => {
    const world = makeWorld()
    const before = arcLength(world.curve('c', 4))
    let worst = 0
    for (let f = 1; f <= 60; f++) {
      world.setEnd('c', 1, { x: B.x + f * 40, y: B.y, dir: left })
      world.step(1 / 60)
      worst = Math.max(worst, stretch(world))
    }
    expect(worst).toBeLessThan(0.15)
    expect(arcLength(world.curve('c', 4))).toBeGreaterThan(2600)
    for (let f = 59; f >= 0; f--) {
      world.setEnd('c', 1, { x: B.x + f * 40, y: B.y, dir: left })
      world.step(1 / 60)
    }
    settle(world)
    const after = arcLength(world.curve('c', 4))
    expect(after / before).toBeGreaterThan(0.85)
    expect(after / before).toBeLessThan(1.25)
  })

  test('leaves a port along the port direction', () => {
    const world = makeWorld()
    swingEnd(world, 900, 1, () => {})
    settle(world)
    const c = world.get('c')!
    expect(c.x[1]).toBeGreaterThan(c.x[0])
    expect(Math.abs(c.y[1] - c.y[0])).toBeLessThan(0.5)
  })

  test('an end held by the pointer has no forced direction', () => {
    const world = makeWorld()
    for (let f = 1; f <= 30; f++) {
      world.setEnd('c', 1, { x: B.x, y: B.y + f * 8, dir: null })
      world.step(1 / 60)
    }
    settle(world)
    const c = world.get('c')!
    const last = c.n - 1
    expect(c.y[last] - c.y[last - 1]).toBeGreaterThan(0)
  })
})

describe('grabbing', () => {
  function pull(world: CableWorld, to: Vec, frames = 24) {
    const from = middle(world)
    expect(world.grab('c', from)).toBe(true)
    for (let f = 1; f <= frames; f++) {
      const t = f / frames
      world.moveGrab({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t })
      world.step(1 / 60)
    }
  }

  test('the grabbed point follows the pointer in the same frame', () => {
    const world = makeWorld()
    const at = middle(world)
    world.grab('c', at)
    const start = world.grabbedPoint()!
    world.moveGrab({ x: at.x + 40, y: at.y + 60 })
    world.step(1 / 60)
    const now = world.grabbedPoint()!
    expect(now.x - start.x).toBeCloseTo(40, 6)
    expect(now.y - start.y).toBeCloseTo(60, 6)
  })

  test('the cable stays where it was left', () => {
    const world = makeWorld()
    pull(world, { x: 160, y: 200 })
    for (let i = 0; i < 12; i++) world.step(1 / 60)
    const held = world.grabbedPoint()!
    world.release()
    settle(world)
    expect(distanceToPolyline(held, world.curve('c', 4))).toBeLessThan(14)
  })

  test('a flick leaves the cable about where a slow pull does', () => {
    /** Pulls to `to` in the given number of frames, lets go, and says how far off it ends up. */
    const pulled = (to: Vec, frames: number) => {
      const world = makeWorld()
      const from = middle(world)
      expect(world.grab('c', from)).toBe(true)
      world.step(1 / 60)
      for (let i = 1; i < frames; i++) {
        const k = i / frames
        world.moveGrab({ x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k })
        world.step(1 / 60)
      }
      // The last movement and letting go can both come before the next frame.
      world.moveGrab(to)
      world.release()
      settle(world)
      return distanceToPolyline(to, world.curve('c', 4))
    }
    for (const to of [
      { x: 160, y: 60 },
      { x: 160, y: 200 },
      { x: 420, y: -160 },
      { x: 160, y: 420 },
    ]) {
      expect(pulled(to, 1)).toBeLessThan(pulled(to, 30) + 25)
      expect(pulled(to, 4)).toBeLessThan(pulled(to, 30) + 25)
    }
  })

  test('comes to rest within 0.6 s of release', () => {
    for (const to of [
      { x: 160, y: 200 },
      { x: 420, y: -160 },
      { x: -140, y: 60 },
      { x: 170, y: 36 },
    ]) {
      const world = makeWorld()
      pull(world, to, 8)
      world.release()
      expect(settle(world)).toBeLessThanOrEqual(0.6)
    }
  })

  test('does not bounce: once released, movement only dies down', () => {
    const world = makeWorld()
    pull(world, { x: 160, y: 200 }, 10)
    world.release()
    const speeds: number[] = []
    for (let f = 0; f < 40; f++) {
      world.step(1 / 60)
      const c = world.get('c')!
      let v = 0
      for (let i = 0; i < c.n; i++) v = Math.max(v, Math.hypot(c.vx[i], c.vy[i]))
      speeds.push(v)
    }
    const peak = Math.max(...speeds)
    const late = Math.max(...speeds.slice(18))
    expect(late).toBeLessThan(peak * 0.15 + 5)
  })

  test('does not fold into a kink at the grabbed point', () => {
    const world = makeWorld()
    pull(world, { x: 160, y: 260 })
    world.release()
    settle(world)
    const c = world.get('c')!
    let sharpest = 0
    for (let i = 1; i < c.n - 1; i++) {
      const a = Math.atan2(c.y[i] - c.y[i - 1], c.x[i] - c.x[i - 1])
      const b = Math.atan2(c.y[i + 1] - c.y[i], c.x[i + 1] - c.x[i])
      const turn = Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)))
      sharpest = Math.max(sharpest, turn)
    }
    expect(sharpest).toBeLessThan((75 * Math.PI) / 180)
  })

  test('returns false when the point is not on the cable', () => {
    expect(makeWorld().grab('c', { x: 160, y: 400 })).toBe(false)
  })
})

describe('tidying', () => {
  test('eases a pulled cable back to a clean lay within 0.7 s', () => {
    const world = makeWorld()
    world.grab('c', middle(world))
    world.moveGrab({ x: 200, y: 320 })
    for (let i = 0; i < 20; i++) world.step(1 / 60)
    world.release()
    settle(world)
    world.tidy('c')
    expect(settle(world)).toBeLessThanOrEqual(0.7)
    const clean = layPath(A, right, B, left, defaultTuning.slack)
    const worst = Math.max(...world.curve('c', 4).map((p) => distanceToPolyline(p, clean)))
    expect(worst).toBeLessThan(6)
  })

  test('moves smoothly instead of jumping', () => {
    const world = makeWorld()
    world.grab('c', middle(world))
    world.moveGrab({ x: 200, y: 320 })
    for (let i = 0; i < 20; i++) world.step(1 / 60)
    world.release()
    settle(world)
    world.tidy('c')
    const before = world.curve('c', 4)
    world.step(1 / 60)
    const after = world.curve('c', 4)
    const jump = Math.max(...after.map((p) => distanceToPolyline(p, before)))
    expect(jump).toBeGreaterThan(1)
    expect(jump).toBeLessThan(70)
  })

  test('keeps clips where they are', () => {
    const world = makeWorld()
    world.setHolds('c', [{ id: 'k', x: 160, y: 150 }])
    settle(world)
    world.tidy('c')
    settle(world)
    expect(distanceToPolyline({ x: 160, y: 150 }, world.curve('c', 6))).toBeLessThan(0.5)
  })
})

describe('clips', () => {
  test('hold the cable at their position while an end moves', () => {
    const world = makeWorld()
    world.setHolds('c', [{ id: 'k', x: 160, y: 120 }])
    settle(world)
    let worst = 0
    swingEnd(world, 900, 1.5, () => {
      worst = Math.max(worst, distanceToPolyline({ x: 160, y: 120 }, world.curve('c', 6)))
    })
    expect(worst).toBeLessThan(0.5)
  })

  test('removing one frees the cable and it comes to rest', () => {
    const world = makeWorld()
    world.setHolds('c', [{ id: 'k', x: 160, y: 120 }])
    settle(world)
    world.setHolds('c', [])
    expect(settle(world)).toBeLessThanOrEqual(0.7)
  })
})

describe('carrying a whole cable', () => {
  const by = <T extends Vec>(p: T, dx: number, dy: number): T => ({
    ...p,
    x: p.x + dx,
    y: p.y + dy,
  })

  test('keeps its exact shape and stays asleep when everything moves together', () => {
    const world = makeWorld()
    const hold = { id: 'k', x: 160, y: 120 }
    world.setHolds('c', [hold])
    settle(world)
    const before = world.curve('c', 3)
    const start = by(world.end('c', 0), 40, 15)
    const end = by(world.end('c', 1), 40, 15)
    expect(world.carry('c', start, end, [by(hold, 40, 15)])).toBe(true)
    expect(world.awakeCount).toBe(0)
    world.curve('c', 3).forEach((p, i) => {
      expect(p.x).toBeCloseTo(before[i].x + 40)
      expect(p.y).toBeCloseTo(before[i].y + 15)
    })
    expect(world.end('c', 1)).toEqual(end)
  })

  test('does nothing when the ends, or a clip, move differently', () => {
    const world = makeWorld()
    const hold = { id: 'k', x: 160, y: 120 }
    world.setHolds('c', [hold])
    settle(world)
    const start = world.end('c', 0)
    const end = world.end('c', 1)
    expect(world.carry('c', by(start, 40, 0), end, [hold])).toBe(false)
    expect(world.carry('c', by(start, 40, 0), by(end, 40, 0), [hold])).toBe(false)
    expect(world.carry('c', by(start, 40, 0), by(end, 40, 0), [])).toBe(false)
    expect(world.end('c', 0)).toEqual(start)
  })
})

describe('tied stretches and slack', () => {
  test('a taut stretch between two ties is pulled straight', () => {
    const world = makeWorld()
    const from = { x: 60, y: 110 }
    const to = { x: 260, y: 150 }
    // As a bundle does it: a lead-in and a lead-out keep the ties in line with the stretch.
    world.setHolds('c', [
      { id: 't1<', x: 40, y: 106, taut: true },
      { id: 't1', ...from, taut: true },
      { id: 't2', ...to, taut: true },
      { id: 't2>', x: 280, y: 154 },
    ])
    world.tidy('c')
    settle(world)
    const tied = world.curve('c', 6).filter((p) => p.x > 100 && p.x < 230)
    expect(tied.length).toBeGreaterThan(8)
    for (const p of tied) expect(distanceToPolyline(p, [from, to])).toBeLessThan(1)
  })

  test('a cable can have more slack than the rest of the table', () => {
    const world = makeWorld()
    world.setSlack('c', 0.35)
    world.tidy('c')
    settle(world)
    const wanted = arcLength(layPath(A, right, B, left, 0.35))
    expect(arcLength(world.curve('c', 6)) / wanted).toBeCloseTo(1, 1)
  })
})

describe('robustness', () => {
  test('ends in the same shape at 30, 60 and 144 Hz', () => {
    const shapes = [30, 60, 144].map((hz) => {
      const world = makeWorld()
      const at = middle(world)
      world.grab('c', at)
      for (let f = 1; f <= hz / 2; f++) {
        const t = f / (hz / 2)
        world.moveGrab({ x: at.x + 60 * t, y: at.y + 170 * t })
        world.step(1 / hz)
      }
      world.release()
      settle(world, hz)
      return world.curve('c', 4)
    })
    for (const other of [shapes[0], shapes[2]]) {
      const worst = Math.max(...other.map((p) => distanceToPolyline(p, shapes[1])))
      expect(worst).toBeLessThan(4)
    }
  })

  test('a long stall does not cause a jump', () => {
    const world = makeWorld()
    world.setEnd('c', 1, { x: B.x + 50, y: B.y, dir: left })
    world.step(3)
    expect(stretch(world)).toBeLessThan(0.15)
    expect(settle(world)).toBeLessThan(1)
  })

  test('recovers from invalid numbers and warns once', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const world = makeWorld()
    const c = world.get('c')!
    world.setEnd('c', 1, { x: B.x + 5, y: B.y, dir: left })
    c.x[4] = Number.NaN
    for (let i = 0; i < 10; i++) world.step(1 / 60)
    c.y[3] = Number.POSITIVE_INFINITY
    world.wake('c')
    for (let i = 0; i < 60; i++) world.step(1 / 60)
    for (let i = 0; i < c.n; i++) expect(Number.isFinite(c.x[i] + c.y[i])).toBe(true)
    expect(warn).toHaveBeenCalledTimes(1)
  })

  test('two ports in the same place are allowed', () => {
    const world = new CableWorld({ ...defaultTuning })
    world.add({ id: 'c', start: { ...A, dir: right }, end: { ...A, dir: right }, path: [] })
    world.wake('c')
    for (let i = 0; i < 60; i++) world.step(1 / 60)
    const c = world.get('c')!
    for (let i = 0; i < c.n; i++) expect(Number.isFinite(c.x[i] + c.y[i])).toBe(true)
  })

  test('100 awake cables all come to rest', () => {
    const world = new CableWorld({ ...defaultTuning })
    for (let k = 0; k < 100; k++) {
      const s = { x: (k % 10) * 90, y: Math.floor(k / 10) * 70 }
      const e = { x: s.x + 150 + ((k * 37) % 400), y: s.y + ((k * 91) % 500) - 250 }
      world.add({
        id: `${k}`,
        start: { ...s, dir: right },
        end: { ...e, dir: left },
        path: layPath(s, right, e, left, defaultTuning.slack),
      })
    }
    for (let k = 0; k < 100; k++) world.wake(`${k}`)
    for (let f = 0; f < 60; f++) world.step(1 / 60)
    expect(world.awakeCount).toBe(0)
  })

  test('reports each cable that comes to rest', () => {
    const world = makeWorld()
    const rested: string[] = []
    world.onRest = (id) => rested.push(id)
    world.setEnd('c', 1, { x: B.x + 40, y: B.y, dir: left })
    settle(world)
    expect(rested).toEqual(['c'])
  })
})

describe('nearest', () => {
  test('finds the closest cable within reach', () => {
    const world = makeWorld()
    world.add({
      id: 'd',
      start: { x: 0, y: 300, dir: right },
      end: { x: 320, y: 300, dir: left },
      path: [],
    })
    expect(world.nearest(middle(world), 20)?.id).toBe('c')
    expect(world.nearest(middle(world, 'd'), 20)?.id).toBe('d')
    expect(world.nearest({ x: 160, y: 700 }, 20)).toBeNull()
  })
})
