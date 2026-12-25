import type { SoundName } from '../settings/settings'

/** One knock of something small: a burst of noise and a few tones that ring briefly. */
interface Knock {
  /** When it happens, s. */
  at: number
  /** Noise level, how fast it dies away (s), and how bright it is (0 dull, 1 white). */
  noise: [level: number, decay: number, bright: number]
  /** Frequency (Hz), level, and how fast it dies away (s). */
  tones: [frequency: number, level: number, decay: number][]
}

/** Peak level of each sound, and what it is made of. */
const recipes: Record<SoundName, { level: number; knocks: Knock[] }> = {
  // A plug sliding in, then the latch.
  seat: {
    level: 0.6,
    knocks: [
      { at: 0, noise: [0.3, 0.009, 0.35], tones: [] },
      {
        at: 0.03,
        noise: [0.7, 0.003, 0.8],
        tones: [
          [2350, 0.45, 0.009],
          [1280, 0.5, 0.014],
          [210, 0.7, 0.022],
        ],
      },
    ],
  },
  // The latch letting go, then the plug sliding out.
  unplug: {
    level: 0.5,
    knocks: [
      {
        at: 0,
        noise: [0.6, 0.002, 0.7],
        tones: [
          [1750, 0.4, 0.007],
          [320, 0.4, 0.014],
        ],
      },
      { at: 0.018, noise: [0.35, 0.014, 0.3], tones: [] },
    ],
  },
  // Fingers closing on rubber.
  grab: {
    level: 0.16,
    knocks: [{ at: 0, noise: [0.5, 0.005, 0.15], tones: [[260, 0.7, 0.012]] }],
  },
  // Two teeth of a tie.
  fasten: {
    level: 0.5,
    knocks: [
      { at: 0, noise: [0.6, 0.002, 0.9], tones: [[3100, 0.4, 0.004]] },
      {
        at: 0.034,
        noise: [0.8, 0.0025, 0.9],
        tones: [
          [2600, 0.5, 0.006],
          [520, 0.4, 0.012],
        ],
      },
    ],
  },
  // A small panel set down on a bench.
  place: {
    level: 0.55,
    knocks: [
      {
        at: 0,
        noise: [0.35, 0.004, 0.25],
        tones: [
          [145, 0.9, 0.035],
          [390, 0.4, 0.016],
          [910, 0.15, 0.008],
        ],
      },
    ],
  },
  // The same plug against something it does not fit.
  refuse: {
    level: 0.45,
    knocks: [
      { at: 0, noise: [0.3, 0.005, 0.12], tones: [[175, 0.8, 0.02]] },
      { at: 0.075, noise: [0.25, 0.005, 0.12], tones: [[150, 0.8, 0.026]] },
    ],
  },
}

/** Time to rise from silence, s. Any faster and speakers click. */
const RISE = 0.0008

/** Makes a sound as samples between -1 and 1. The same name always gives the same sound. */
export function synthesize(name: SoundName, rate: number): Float32Array {
  const { level, knocks } = recipes[name]
  // Every part is down to a thousandth after seven times its decay.
  const end = Math.max(
    ...knocks.map((k) => k.at + 7 * Math.max(k.noise[1], ...k.tones.map((t) => t[2]))),
  )
  const out = new Float32Array(Math.ceil(Math.max(0.035, end) * rate))
  let seed = 1
  const random = () => {
    seed = (seed * 48_271) % 2_147_483_647
    return (seed / 2_147_483_647) * 2 - 1
  }
  for (const { at, noise, tones } of knocks) {
    const start = Math.round(at * rate)
    const [amount, decay, bright] = noise
    let smooth = 0
    for (let i = start; i < out.length; i++) {
      const t = (i - start) / rate
      smooth += (random() - smooth) * bright
      let v = smooth * amount * Math.exp(-t / decay)
      for (const [f, a, d] of tones) v += Math.sin(2 * Math.PI * f * t) * a * Math.exp(-t / d)
      out[i] += v * Math.min(1, t / RISE)
    }
  }
  const peak = out.reduce((m, v) => Math.max(m, Math.abs(v)), 0)
  const fade = Math.round(0.004 * rate)
  for (let i = 0; i < out.length; i++) {
    out[i] *= (level / peak) * Math.min(1, (out.length - 1 - i) / fade)
  }
  return out
}
