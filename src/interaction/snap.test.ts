import { describe, expect, test } from 'vitest'
import { magnet, SNAP_DISTANCE, snapBox } from './snap'

describe('node snapping', () => {
  const other = { x: 300, y: 100, w: 100, h: 60 }

  test('lines up an edge that is close to another node', () => {
    const s = snapBox({ x: 303, y: 400, w: 80, h: 40 }, [other], { reach: 6, grid: null })
    expect(s.dx).toBe(-3)
    expect(s.dy).toBe(0)
    expect(s.guides).toHaveLength(1)
    expect(s.guides[0]).toMatchObject({ axis: 'x', at: 300, from: 100, to: 440 })
  })

  test('lines up centers', () => {
    const s = snapBox({ x: 0, y: 112, w: 50, h: 40 }, [other], { reach: 6, grid: null })
    expect(s.dy).toBe(-2)
  })

  test('leaves a node alone when nothing is near', () => {
    const s = snapBox({ x: 700, y: 700, w: 80, h: 40 }, [other], { reach: 6, grid: null })
    expect(s).toEqual({ dx: 0, dy: 0, guides: [] })
  })

  test('uses the grid when nothing lines up', () => {
    const s = snapBox({ x: 703, y: 698, w: 80, h: 40 }, [other], { reach: 6, grid: 20 })
    expect([s.dx, s.dy]).toEqual([-3, 2])
    expect(s.guides).toEqual([])
  })
})

describe('port magnet', () => {
  const port = { x: 100, y: 100 }

  test('does nothing out of reach and seats fully when close', () => {
    expect(magnet({ x: 100 + SNAP_DISTANCE, y: 100 }, port, 1)).toBe(0)
    expect(magnet({ x: 104, y: 100 }, port, 1)).toBe(1)
  })

  test('pulls harder the closer the plug gets', () => {
    const pulls = [26, 20, 14, 10].map((d) => magnet({ x: 100 + d, y: 100 }, port, 1))
    expect(pulls).toEqual([...pulls].sort((a, b) => a - b))
  })

  test('reaches the same distance on screen at any zoom', () => {
    expect(magnet({ x: 100 + SNAP_DISTANCE, y: 100 }, port, 0.5)).toBeGreaterThan(0)
    expect(magnet({ x: 100 + SNAP_DISTANCE * 0.6, y: 100 }, port, 2)).toBe(0)
  })
})
