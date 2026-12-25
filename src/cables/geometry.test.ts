import { describe, expect, test } from 'vitest'
import {
  arcLength,
  curveThrough,
  distanceToPolyline,
  layPath,
  resample,
  simplify,
  type Vec,
} from './geometry'

const right = { x: 1, y: 0 }
const left = { x: -1, y: 0 }

describe('layPath', () => {
  test('starts and ends exactly on the ports', () => {
    const p = layPath({ x: 10, y: 20 }, right, { x: 400, y: 160 }, left, 0.12)
    expect(p[0]).toEqual({ x: 10, y: 20 })
    expect(p.at(-1)).toEqual({ x: 400, y: 160 })
  })

  test('leaves each port along the port direction', () => {
    const p = layPath({ x: 0, y: 0 }, right, { x: 300, y: 200 }, left, 0.12)
    const out = { x: p[1].x - p[0].x, y: p[1].y - p[0].y }
    const into = { x: p.at(-1)!.x - p.at(-2)!.x, y: p.at(-1)!.y - p.at(-2)!.y }
    expect(out.x).toBeGreaterThan(Math.abs(out.y) * 4)
    expect(into.x).toBeGreaterThan(Math.abs(into.y) * 4)
  })

  test('has visible slack but no wild detour', () => {
    const p = layPath({ x: 0, y: 0 }, right, { x: 400, y: 0 }, left, 0.12)
    expect(arcLength(p)).toBeGreaterThan(400 * 1.02)
    expect(arcLength(p)).toBeLessThan(400 * 1.35)
  })

  test('gives the same path for the same input', () => {
    const make = () => layPath({ x: 0, y: 0 }, right, { x: 90, y: 300 }, left, 0.2)
    expect(make()).toEqual(make())
  })
})

describe('simplify and resample', () => {
  const wavy: Vec[] = Array.from({ length: 80 }, (_, i) => ({
    x: i * 6,
    y: Math.sin(i / 9) * 50,
  }))

  test('keeps at most 16 points and both ends', () => {
    const s = simplify(wavy, 16)
    expect(s.length).toBeLessThanOrEqual(16)
    expect(s[0]).toEqual(wavy[0])
    expect(s.at(-1)).toEqual(wavy.at(-1))
  })

  test('a simplified path redraws within 2 px of the original', () => {
    const redrawn = curveThrough(simplify(wavy, 16), 8)
    const worst = Math.max(...wavy.map((p) => distanceToPolyline(p, redrawn)))
    expect(worst).toBeLessThan(2)
  })

  test('resample spaces points evenly and keeps the ends', () => {
    const r = resample(wavy, 20)
    expect(r).toHaveLength(20)
    expect(r[0]).toEqual(wavy[0])
    expect(r.at(-1)).toEqual(wavy.at(-1))
    const gaps = r.slice(1).map((p, i) => Math.hypot(p.x - r[i].x, p.y - r[i].y))
    expect(Math.max(...gaps) / Math.min(...gaps)).toBeLessThan(1.1)
  })

  test('survives repeated points', () => {
    const r = resample(
      [
        { x: 5, y: 5 },
        { x: 5, y: 5 },
        { x: 5, y: 5 },
      ],
      10,
    )
    for (const p of r) expect(p).toEqual({ x: 5, y: 5 })
  })
})

describe('curveThrough', () => {
  test('passes through every control point', () => {
    const pts: Vec[] = [
      { x: 0, y: 0 },
      { x: 50, y: 40 },
      { x: 120, y: -10 },
      { x: 200, y: 30 },
    ]
    const c = curveThrough(pts, 4)
    for (const p of pts) expect(distanceToPolyline(p, c)).toBeLessThan(1e-9)
  })
})
