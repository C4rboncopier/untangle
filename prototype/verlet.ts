import type { Cable } from '../src/cables/cable'

/**
 * The common textbook approach, for comparison only: one Verlet step per frame, then repeated
 * relaxation. No friction, reach limit, paying out or sleeping.
 */
export function stepVerlet(cable: Cable, dt: number, iterations = 16): void {
  const { x, y, vx, vy, rest, n } = cable
  const fixed = new Set([0, n - 1])
  if (cable.start.dir) fixed.add(1)
  if (cable.end.dir) fixed.add(n - 2)
  if (cable.grab) fixed.add(cable.grab.index)
  const px = x.slice(0, n)
  const py = y.slice(0, n)
  for (let i = 0; i < n; i++) {
    if (fixed.has(i)) continue
    x[i] += vx[i] * 0.97 * dt
    y[i] += vy[i] * 0.97 * dt
  }
  const pin = (i: number, tx: number, ty: number) => {
    x[i] = tx
    y[i] = ty
  }
  const { start, end, grab } = cable
  pin(0, start.x, start.y)
  if (start.dir) pin(1, start.x + start.dir.x * rest[0], start.y + start.dir.y * rest[0])
  pin(n - 1, end.x, end.y)
  if (end.dir) pin(n - 2, end.x + end.dir.x * rest[n - 2], end.y + end.dir.y * rest[n - 2])
  if (grab) pin(grab.index, grab.x, grab.y)
  for (let k = 0; k < iterations; k++) {
    for (let i = 0; i < n - 1; i++) {
      const a = fixed.has(i) ? 0 : 1
      const b = fixed.has(i + 1) ? 0 : 1
      if (a + b === 0) continue
      const dx = x[i + 1] - x[i]
      const dy = y[i + 1] - y[i]
      const d = Math.hypot(dx, dy) || 1e-9
      const c = (d - rest[i]) / (d * (a + b))
      x[i] += dx * c * a
      y[i] += dy * c * a
      x[i + 1] -= dx * c * b
      y[i + 1] -= dy * c * b
    }
  }
  for (let i = 0; i < n; i++) {
    vx[i] = (x[i] - px[i]) / dt
    vy[i] = (y[i] - py[i]) / dt
  }
}
