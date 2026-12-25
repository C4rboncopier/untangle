// Simulation cost in isolation. Run alone: other work on the machine distorts the numbers.
import { runnerImport } from 'vite'

const load = async (file) => (await runnerImport(file)).module
const { CableWorld } = await load('./src/cables/world.ts')
const { defaultTuning } = await load('./src/cables/tuning.ts')
const { layPath } = await load('./src/cables/geometry.ts')

const right = { x: 1, y: 0 }
const left = { x: -1, y: 0 }

function build(count) {
  const world = new CableWorld({ ...defaultTuning })
  const ends = []
  for (let k = 0; k < count; k++) {
    const s = { x: (k % 25) * 60, y: Math.floor(k / 25) * 80, dir: right }
    const e = { x: s.x + 180 + ((k * 37) % 320), y: s.y + ((k * 91) % 400) - 200, dir: left }
    world.add({ id: `${k}`, start: s, end: e, path: layPath(s, right, e, left, 0.05) })
    ends.push(e)
  }
  return { world, ends }
}

function measure(count, moving) {
  const { world, ends } = build(count)
  const times = []
  for (let f = 0; f < 480; f++) {
    for (let k = 0; k < moving; k++) {
      const e = ends[k]
      const t = f / 60
      world.setEnd(`${k}`, 1, {
        x: e.x + 120 * Math.sin(t * 5),
        y: e.y + 120 * Math.sin(t * 4),
        dir: left,
      })
    }
    const before = performance.now()
    world.step(1 / 60)
    times.push(performance.now() - before)
  }
  const kept = times.slice(60).sort((a, b) => a - b)
  const at = (q) => Number(kept[Math.floor(kept.length * q)].toFixed(3))
  let particles = 0
  for (const id of world.ids()) particles += world.get(id).n
  return {
    cables: count,
    moving,
    particles: Math.round(particles / count),
    p50: at(0.5),
    p95: at(0.95),
    p99: at(0.99),
  }
}

measure(100, 100) // warm-up
console.table([
  measure(100, 10),
  measure(100, 100),
  measure(500, 500),
  measure(2000, 40),
  measure(500, 0),
])
