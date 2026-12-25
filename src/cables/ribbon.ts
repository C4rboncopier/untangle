import { curveAt } from './geometry'

/**
 * Turns a cable's particles into a flat strip along a smooth curve. Knows nothing about the
 * renderer: it fills plain arrays that a mesh can upload.
 */
export class Ribbon {
  /** Curve samples between neighbouring particles. */
  static readonly SAMPLES = 4

  positions = new Float32Array(0)
  /** For each vertex: distance along the cable, then signed distance from its centre, in px. */
  uvs = new Float32Array(0)
  indices = new Uint32Array(0)
  vertexCount = 0
  indexCount = 0

  /** Returns true when the buffers were replaced by larger ones. */
  build(x: ArrayLike<number>, y: ArrayLike<number>, n: number, half: number): boolean {
    const samples = (n - 1) * Ribbon.SAMPLES + 1
    const grew = this.reserve(samples)
    const { positions, uvs } = this
    const p = { x: 0, y: 0 }
    const ahead = { x: 0, y: 0 }
    curveAt(x, y, n, 0, 0, p)
    let backX = p.x
    let backY = p.y
    let nx = 0
    let ny = 1
    let along = 0
    for (let s = 0; s < samples; s++) {
      if (s < samples - 1) {
        const k = s + 1
        const i = Math.min(n - 2, Math.floor(k / Ribbon.SAMPLES))
        curveAt(x, y, n, i, k / Ribbon.SAMPLES - i, ahead)
      }
      const dx = ahead.x - backX
      const dy = ahead.y - backY
      const d = Math.hypot(dx, dy)
      if (d > 1e-6) {
        nx = -dy / d
        ny = dx / d
      }
      along += Math.hypot(p.x - backX, p.y - backY)
      const v = s * 4
      positions[v] = p.x - nx * half
      positions[v + 1] = p.y - ny * half
      positions[v + 2] = p.x + nx * half
      positions[v + 3] = p.y + ny * half
      uvs[v] = along
      uvs[v + 1] = -half
      uvs[v + 2] = along
      uvs[v + 3] = half
      backX = p.x
      backY = p.y
      p.x = ahead.x
      p.y = ahead.y
    }
    this.vertexCount = samples * 2
    this.indexCount = (samples - 1) * 6
    return grew
  }

  private reserve(samples: number): boolean {
    if (this.positions.length >= samples * 4) return false
    const size = Math.ceil(samples * 1.5)
    this.positions = new Float32Array(size * 4)
    this.uvs = new Float32Array(size * 4)
    this.indices = new Uint32Array((size - 1) * 6)
    for (let s = 0; s < size - 1; s++) {
      const a = s * 2
      this.indices.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], s * 6)
    }
    return true
  }
}
