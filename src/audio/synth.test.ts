import { describe, expect, test } from 'vitest'
import { soundNames } from '../settings/settings'
import { synthesize } from './synth'

const RATE = 48_000
const peak = (s: Float32Array) => s.reduce((m, v) => Math.max(m, Math.abs(v)), 0)
/** Loudness of the loudest 20 ms. */
function loudness(s: Float32Array): number {
  const size = RATE * 0.02
  let best = 0
  for (let from = 0; from + size <= s.length; from += size / 4) {
    let sum = 0
    for (let i = 0; i < size; i++) sum += s[from + i] ** 2
    best = Math.max(best, Math.sqrt(sum / size))
  }
  return best
}

describe.each(soundNames)('%s', (name) => {
  const sound = synthesize(name, RATE)

  test('is short', () => {
    const ms = (sound.length / RATE) * 1000
    expect(ms).toBeGreaterThan(30)
    expect(ms).toBeLessThan(260)
  })

  test('is audible and never clips', () => {
    expect(peak(sound)).toBeGreaterThan(0.1)
    expect(peak(sound)).toBeLessThanOrEqual(0.9)
    expect(sound.every(Number.isFinite)).toBe(true)
  })

  test('starts and ends in silence, so speakers do not pop', () => {
    expect(Math.abs(sound[0])).toBeLessThan(0.01)
    expect(peak(sound.slice(-48))).toBeLessThan(0.005)
  })

  test('comes out the same every time', () => {
    expect(synthesize(name, RATE)).toEqual(sound)
  })
})

test('picking up a cable, the most frequent action, is the quietest', () => {
  const grab = loudness(synthesize('grab', RATE))
  for (const name of soundNames) {
    if (name !== 'grab') expect(loudness(synthesize(name, RATE))).toBeGreaterThan(grab * 1.4)
  }
})
