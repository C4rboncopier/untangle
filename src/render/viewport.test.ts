import { expect, test } from 'vitest'
import { MAX_ZOOM, MIN_ZOOM, Viewport } from './viewport'

test('zooming keeps the point under the pointer still', () => {
  const v = new Viewport()
  v.resize(800, 600)
  v.panBy(-130, 45)
  const pointer = { x: 311, y: 97 }
  const before = v.toWorld(pointer)
  for (const factor of [1.3, 1.3, 0.4, 2]) v.zoomAt(pointer, factor)
  const after = v.toWorld(pointer)
  expect(after.x).toBeCloseTo(before.x, 9)
  expect(after.y).toBeCloseTo(before.y, 9)
})

test('zoom stays within its limits', () => {
  const v = new Viewport()
  v.zoomAt({ x: 0, y: 0 }, 1000)
  expect(v.zoom).toBe(MAX_ZOOM)
  v.zoomAt({ x: 0, y: 0 }, 1e-6)
  expect(v.zoom).toBe(MIN_ZOOM)
})

test('screen and world conversions undo each other', () => {
  const v = new Viewport()
  v.set({ x: 40, y: -7, zoom: 0.7 })
  const p = v.toWorld(v.toScreen({ x: 12, y: 34 }))
  expect(p.x).toBeCloseTo(12)
  expect(p.y).toBeCloseTo(34)
})

test('fitting centers the content and never magnifies it past 100%', () => {
  const v = new Viewport()
  v.resize(1000, 600)
  const small = v.fitted({ x: 100, y: 100, w: 200, h: 100 })
  expect(small.zoom).toBe(1)
  v.set(small)
  expect(v.toScreen({ x: 200, y: 150 })).toEqual({ x: 500, y: 300 })
  const large = v.fitted({ x: 0, y: 0, w: 5000, h: 500 })
  expect(large.zoom).toBeLessThan(0.2)
})
