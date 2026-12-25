import { describe, expect, test } from 'vitest'
import { Ribbon } from './ribbon'

const x = Float64Array.from([0, 40, 90, 150, 170])
const y = Float64Array.from([0, 10, -20, 0, 60])

describe('Ribbon', () => {
  test('runs exactly through every particle', () => {
    const r = new Ribbon()
    r.build(x, y, 5, 7)
    for (let i = 0; i < 5; i++) {
      const v = i * 4 * 4
      const cx = (r.positions[v] + r.positions[v + 2]) / 2
      const cy = (r.positions[v + 1] + r.positions[v + 3]) / 2
      expect(cx).toBeCloseTo(x[i], 3)
      expect(cy).toBeCloseTo(y[i], 3)
    }
  })

  test('more steps turn a bend in smaller angles, through the same particles', () => {
    const sharpest = (steps: number) => {
      const r = new Ribbon()
      r.build(x, y, 5, 7, steps)
      const middle = (s: number) =>
        [0, 1].map((k) => (r.positions[s * 4 + k] + r.positions[s * 4 + k + 2]) / 2)
      let most = 0
      for (let s = 1; s < r.vertexCount / 2 - 1; s++) {
        const [a, b, c] = [middle(s - 1), middle(s), middle(s + 1)]
        const turn = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0])
        most = Math.max(most, Math.abs(turn))
      }
      expect(middle(steps)[0]).toBeCloseTo(40, 3)
      return most
    }
    expect(sharpest(16)).toBeLessThan(sharpest(4) / 3)
  })

  test('has the requested width everywhere', () => {
    const r = new Ribbon()
    r.build(x, y, 5, 7)
    for (let v = 0; v < r.vertexCount * 2; v += 4) {
      const w = Math.hypot(
        r.positions[v] - r.positions[v + 2],
        r.positions[v + 1] - r.positions[v + 3],
      )
      expect(w).toBeCloseTo(14, 3)
    }
  })

  test('uvs carry distance along the cable and signed offset from its center', () => {
    const r = new Ribbon()
    r.build(x, y, 5, 7)
    expect(r.uvs[0]).toBe(0)
    expect([r.uvs[1], r.uvs[3]]).toEqual([-7, 7])
    for (let v = 4; v < r.vertexCount * 2; v += 4) {
      expect(r.uvs[v]).toBeGreaterThan(r.uvs[v - 4])
    }
  })

  test('grows for longer cables and reports how much of its buffers is in use', () => {
    const r = new Ribbon()
    r.build(x, y, 5, 7)
    const small = r.indexCount
    const n = 80
    const lx = Float64Array.from({ length: n }, (_, i) => i * 10)
    const grew = r.build(lx, new Float64Array(n), n, 7)
    expect(grew).toBe(true)
    expect(r.indexCount).toBeGreaterThan(small)
    expect(r.build(lx, new Float64Array(n), n, 7)).toBe(false)
  })

  test('stays finite when particles coincide', () => {
    const r = new Ribbon()
    r.build(new Float64Array(6), new Float64Array(6), 6, 7)
    for (let i = 0; i < r.vertexCount * 2; i++) expect(Number.isFinite(r.positions[i])).toBe(true)
  })
})
