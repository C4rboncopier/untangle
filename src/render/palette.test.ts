import { describe, expect, test } from 'vitest'
import { cableColors, paletteFor } from './palette'

type Rgb = [number, number, number]

/** Linear light from a hex color. */
const light = (hex: string) =>
  [1, 3, 5].map((i) => {
    const v = Number.parseInt(hex.slice(i, i + 2), 16) / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }) as Rgb

/** Contrast ratio as WCAG defines it. */
function contrast(a: string, b: string): number {
  const [x, y] = [a, b].map((hex) => {
    const [r, g, bl] = light(hex)
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl + 0.05
  })
  return Math.max(x, y) / Math.min(x, y)
}

function oklab([r, g, b]: Rgb): Rgb {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}

/** Full-strength color blindness, from Machado, Oliveira and Fernandes, 2009. */
const eyes: Record<string, number[]> = {
  'full color vision': [1, 0, 0, 0, 1, 0, 0, 0, 1],
  protanopia: [
    0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998,
  ],
  deuteranopia: [
    0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881,
  ],
  tritanopia: [
    1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039,
  ],
}
const seen = (m: number[], c: Rgb) =>
  [0, 3, 6].map((i) =>
    Math.min(1, Math.max(0, m[i] * c[0] + m[i + 1] * c[1] + m[i + 2] * c[2])),
  ) as Rgb

/** The two cable colors that look most alike, and how far apart they are. */
function closest(cables: Record<string, string>, eye: number[]): [number, string] {
  let best: [number, string] = [9, '']
  cableColors.forEach((a, i) => {
    for (const b of cableColors.slice(i + 1)) {
      const [x, y] = [a, b].map((c) => oklab(seen(eye, light(cables[c]))))
      const d = Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2])
      if (d < best[0]) best = [d, `${a} and ${b}`]
    }
  })
  return best
}

describe.each(['dark', 'light'] as const)('%s', (theme) => {
  const p = paletteFor(theme, false)

  test('text can be read', () => {
    expect(contrast(p.text, p.face)).toBeGreaterThan(7)
    for (const behind of [p.face, p.group]) {
      expect(contrast(p.muted, behind)).toBeGreaterThan(4.5)
    }
    expect(contrast(p.icon, p.face)).toBeGreaterThan(4.5)
    expect(contrast(p.select, p.canvas)).toBeGreaterThan(4.5)
  })

  test.each(cableColors)('a %s cable stands out from the table and from groups', (color) => {
    expect(contrast(p.cables[color], p.canvas)).toBeGreaterThan(3)
    expect(contrast(p.cables[color], p.group)).toBeGreaterThan(theme === 'dark' ? 3 : 2.7)
  })

  test('a tie does not look like a gap in the cables', () => {
    expect(contrast(p.tie, p.canvas)).toBeGreaterThan(7)
    expect(contrast(p.tie, p.group)).toBeGreaterThan(7)
  })

  test.each(Object.keys(eyes))('no two cables look the same with %s', (eye) => {
    const [distance, pair] = closest(p.cables, eyes[eye])
    const least = eye === 'full color vision' ? 0.089 : theme === 'dark' ? 0.085 : 0.049
    expect(distance, pair).toBeGreaterThan(least)
  })

  test('high contrast makes every outline visible', () => {
    const h = paletteFor(theme, true)
    expect(contrast(h.muted, h.face)).toBeGreaterThan(7)
    expect(contrast(h.edge, h.canvas)).toBeGreaterThan(3)
    expect(contrast(h.edge, h.face)).toBeGreaterThan(3)
    expect(contrast(h.groupEdge, h.canvas)).toBeGreaterThan(3)
    expect(contrast(h.socketRing, h.face)).toBeGreaterThan(3)
    for (const c of cableColors) expect(contrast(h.cables[c], h.canvas)).toBeGreaterThan(3.5)
  })
})
