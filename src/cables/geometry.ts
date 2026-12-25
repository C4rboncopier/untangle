export interface Vec {
  x: number
  y: number
}

const dist = (a: Vec, b: Vec) => Math.hypot(b.x - a.x, b.y - a.y)

export function arcLength(points: readonly Vec[]): number {
  let total = 0
  for (let i = 1; i < points.length; i++) total += dist(points[i - 1], points[i])
  return total
}

/** Closest point to `p` on segment `a`-`b`, as a fraction from `a` to `b`. */
export function projectOnSegment(p: Vec, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax
  const dy = by - ay
  const len2 = dx * dx + dy * dy
  if (len2 === 0) return 0
  const t = ((p.x - ax) * dx + (p.y - ay) * dy) / len2
  return Math.max(0, Math.min(1, t))
}

export function distanceToPolyline(p: Vec, line: readonly Vec[]): number {
  if (line.length === 1) return dist(p, line[0])
  let best = Number.POSITIVE_INFINITY
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]
    const b = line[i]
    const t = projectOnSegment(p, a.x, a.y, b.x, b.y)
    best = Math.min(best, Math.hypot(a.x + (b.x - a.x) * t - p.x, a.y + (b.y - a.y) * t - p.y))
  }
  return best
}

/**
 * Point at fraction `t` between control points `i` and `i + 1` of a centripetal Catmull-Rom
 * curve. Centripetal spacing never loops or overshoots between uneven points.
 */
export function curveAt(
  x: ArrayLike<number>,
  y: ArrayLike<number>,
  n: number,
  i: number,
  t: number,
  out: Vec,
): Vec {
  const x1 = x[i]
  const y1 = y[i]
  const x2 = x[i + 1]
  const y2 = y[i + 1]
  const x0 = i > 0 ? x[i - 1] : 2 * x1 - x2
  const y0 = i > 0 ? y[i - 1] : 2 * y1 - y2
  const x3 = i + 2 < n ? x[i + 2] : 2 * x2 - x1
  const y3 = i + 2 < n ? y[i + 2] : 2 * y2 - y1
  // Knot spacing is the square root of each distance.
  const d1 = Math.sqrt(Math.sqrt((x1 - x0) ** 2 + (y1 - y0) ** 2))
  const d2 = Math.sqrt(Math.sqrt((x2 - x1) ** 2 + (y2 - y1) ** 2))
  const d3 = Math.sqrt(Math.sqrt((x3 - x2) ** 2 + (y3 - y2) ** 2))
  if (d2 < 1e-6) {
    out.x = x1
    out.y = y1
    return out
  }
  // Tangents of the equivalent Hermite segment. A repeated neighbour contributes nothing.
  let m1x = x2 - x1
  let m1y = y2 - y1
  let m2x = m1x
  let m2y = m1y
  if (d1 > 1e-6) {
    m1x += d2 * ((x1 - x0) / d1 - (x2 - x0) / (d1 + d2))
    m1y += d2 * ((y1 - y0) / d1 - (y2 - y0) / (d1 + d2))
  }
  if (d3 > 1e-6) {
    m2x += d2 * ((x3 - x2) / d3 - (x3 - x1) / (d2 + d3))
    m2y += d2 * ((y3 - y2) / d3 - (y3 - y1) / (d2 + d3))
  }
  const t2 = t * t
  const t3 = t2 * t
  const h1 = 2 * t3 - 3 * t2 + 1
  const h2 = t3 - 2 * t2 + t
  const h3 = -2 * t3 + 3 * t2
  const h4 = t3 - t2
  out.x = h1 * x1 + h2 * m1x + h3 * x2 + h4 * m2x
  out.y = h1 * y1 + h2 * m1y + h3 * y2 + h4 * m2y
  return out
}

/** Smooth curve through every point, with `samples` steps between neighbours. */
export function curveThrough(points: readonly Vec[], samples: number): Vec[] {
  if (points.length < 2) return points.map((p) => ({ ...p }))
  const x = points.map((p) => p.x)
  const y = points.map((p) => p.y)
  const out: Vec[] = []
  for (let i = 0; i < points.length - 1; i++) {
    for (let s = 0; s < samples; s++) {
      out.push(curveAt(x, y, points.length, i, s / samples, { x: 0, y: 0 }))
    }
  }
  out.push({ ...points[points.length - 1] })
  return out
}

/** `count` points spread evenly along a polyline, ends included. */
export function resample(points: readonly Vec[], count: number): Vec[] {
  const total = arcLength(points)
  const out: Vec[] = [{ ...points[0] }]
  let i = 1
  let walked = 0
  for (let k = 1; k < count - 1; k++) {
    const target = (total * k) / (count - 1)
    while (i < points.length - 1 && walked + dist(points[i - 1], points[i]) < target) {
      walked += dist(points[i - 1], points[i])
      i++
    }
    const a = points[i - 1]
    const b = points[i]
    const seg = dist(a, b)
    const t = seg > 0 ? (target - walked) / seg : 0
    out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
  }
  out.push({ ...points[points.length - 1] })
  return out
}

/**
 * Fewest original points, up to `max`, whose smooth curve still matches the original.
 * Keeps the second and second-to-last points so the exit direction at each port survives.
 */
export function simplify(points: readonly Vec[], max: number, tolerance = 0.4): Vec[] {
  const last = points.length - 1
  if (points.length <= Math.min(max, 4)) return points.map((p) => ({ ...p }))
  const picked = [0, 1, last - 1, last]
  while (picked.length < max) {
    const control = picked.map((i) => points[i])
    const curve = curveThrough(control, 8)
    let worst = tolerance
    let worstIndex = -1
    let slot = 0
    for (let s = 0; s < picked.length - 1; s++) {
      const section = curve.slice(s * 8, s * 8 + 9)
      for (let i = picked[s] + 1; i < picked[s + 1]; i++) {
        const d = distanceToPolyline(points[i], section)
        if (d > worst) {
          worst = d
          worstIndex = i
          slot = s + 1
        }
      }
    }
    if (worstIndex < 0) break
    picked.splice(slot, 0, worstIndex)
  }
  return picked.map((i) => ({ ...points[i] }))
}

/**
 * The shape of a freshly laid cable: straight out of each port, then a relaxed curve with
 * `slack` spare length. The spare always bows the same way so neighbouring cables nest.
 */
export function layPath(
  start: Vec,
  startDir: Vec | null,
  end: Vec,
  endDir: Vec | null,
  slack: number,
  steps = 28,
): Vec[] {
  const chord = dist(start, end)
  const reach = Math.max(30, Math.min(170, chord * 0.42))
  const c1 = startDir
    ? { x: start.x + startDir.x * reach, y: start.y + startDir.y * reach }
    : { x: start.x + (end.x - start.x) / 3, y: start.y + (end.y - start.y) / 3 }
  const c2 = endDir
    ? { x: end.x + endDir.x * reach, y: end.y + endDir.y * reach }
    : { x: end.x + (start.x - end.x) / 3, y: end.y + (start.y - end.y) / 3 }

  const points: Vec[] = []
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const u = 1 - t
    const a = u * u * u
    const b = 3 * u * u * t
    const c = 3 * u * t * t
    const d = t * t * t
    points.push({
      x: a * start.x + b * c1.x + c * c2.x + d * end.x,
      y: a * start.y + b * c1.y + c * c2.y + d * end.y,
    })
  }

  const missing = chord * (1 + slack) - arcLength(points)
  if (missing > 0 && chord > 1) {
    // A bow of height h over a span c adds about (pi * h)² / (4c) of length.
    const height = Math.sqrt(4 * chord * missing) / Math.PI
    let nx = -(end.y - start.y) / chord
    let ny = (end.x - start.x) / chord
    if (ny < 0 || (ny === 0 && nx < 0)) {
      nx = -nx
      ny = -ny
    }
    for (let i = 1; i < steps; i++) {
      const bow = height * Math.sin((Math.PI * i) / steps) ** 2
      points[i].x += nx * bow
      points[i].y += ny * bow
    }
  }
  points[0] = { x: start.x, y: start.y }
  points[steps] = { x: end.x, y: end.y }
  return points
}
