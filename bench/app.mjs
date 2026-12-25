// The finished app in a real browser on a real graphics card: `pnpm bench:app` or, for the slower
// built-in card, `pnpm bench:app low`. Run alone: other work on the machine distorts the numbers.
import { chromium } from '@playwright/test'
import { build, preview, runnerImport } from 'vite'

const PORT = 4174
const low = process.argv.includes('low')

const load = async (file) => (await runnerImport(file)).module
const ops = await load('./src/document/ops.ts')
const { genericNode } = await load('./src/presets/nodes.ts')

/** Nodes in a grid, each cable going a few places to the right or down. The first node gets ten. */
function workspace(nodes, cables) {
  const doc = ops.createDoc(`${nodes} nodes`)
  const across = Math.ceil(Math.sqrt(nodes * 1.6))
  const made = Array.from({ length: nodes }, (_, i) => {
    const at = { x: (i % across) * 270, y: Math.floor(i / across) * 150 }
    const node = ops.createNode({ ...genericNode, name: `Node ${i + 1}` }, at)
    ops.addNode(doc, node)
    return node
  })
  const middle = Math.floor(nodes / 2) + Math.floor(across / 2)
  const colors = ['orange', 'teal', 'blue', 'yellow', 'red', 'green', 'violet', 'grey']
  const wire = (a, b, k) =>
    ops.connect(
      doc,
      { nodeId: made[a].id, portId: made[a].ports[1].id },
      { nodeId: made[b].id, portId: made[b].ports[0].id },
      colors[k % colors.length],
    )
  for (let k = 0; k < 10; k++) wire(middle, (middle + 1 + k * 3) % nodes, k)
  // Every round over the nodes reaches a different distance, since a cable can't be added twice.
  const reach = [1, across, across + 1, 2, across * 2, across + 2, 3]
  for (let k = 0; Object.keys(doc.connections).length < cables; k++) {
    if (k >= nodes * reach.length) throw new Error('Not enough different cables')
    wire(k % nodes, (k + reach[Math.floor(k / nodes)]) % nodes, k)
  }
  return { doc, hub: made[middle].id }
}

/** Notes every frame the app asks for, how long its own work took, and every draw call. */
function watch() {
  const m = { work: [], ticks: [], late: [], draws: 0, moved: 0, on: false }
  window.bench = m
  const real = window.requestAnimationFrame.bind(window)
  window.requestAnimationFrame = (run) =>
    real((now) => {
      const from = performance.now()
      run(now)
      const to = performance.now()
      m.work.push(to - from)
      if (m.moved) m.late.push(to - m.moved)
      m.moved = 0
    })
  m.start = () => {
    const ticks = []
    Object.assign(m, { work: [], ticks, late: [], draws: 0, on: true })
    // Stops with its own recording, even if the next one starts before another frame.
    const tick = (now) => {
      if (!m.on || m.ticks !== ticks) return
      ticks.push(now)
      real(tick)
    }
    real(tick)
  }
  m.stop = () => {
    m.on = false
    const gaps = m.ticks.slice(1).map((t, i) => t - m.ticks[i])
    return { gaps, work: m.work, late: m.late }
  }
  addEventListener('pointermove', (e) => (m.moved ||= e.timeStamp), true)
  for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced']) {
    const draw = WebGL2RenderingContext.prototype[name]
    WebGL2RenderingContext.prototype[name] = function (...args) {
      m.draws++
      return draw.apply(this, args)
    }
  }
}

const at = (list, q) => {
  const sorted = [...list].sort((a, b) => a - b)
  return Number(
    (sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] ?? 0).toFixed(1),
  )
}

// Loading the code above switched to development, where React is several times slower.
process.env.NODE_ENV = 'production'
await build({ logLevel: 'error' })
const server = await preview({ preview: { port: PORT, strictPort: true }, logLevel: 'error' })
const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--use-angle=d3d11', low ? '--force_low_power_gpu' : '--force_high_performance_gpu'],
})
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
page.on('pageerror', (e) => console.log('Error on the page:', String(e)))
await page.addInitScript(watch)
await page.goto(`http://localhost:${PORT}`)
await page.locator('.topbar').waitFor()
console.log(
  await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2')
    return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)
  }),
)

const rows = {}
async function record(name, seconds, act) {
  await page.evaluate(() => window.bench.start())
  const until = Date.now() + seconds * 1000
  for (let i = 0; Date.now() < until; i++) await act(i)
  const { gaps, work, late } = await page.evaluate(() => window.bench.stop())
  rows[name] = {
    'frame p50': at(gaps, 0.5),
    'frame p95': at(gaps, 0.95),
    'frame p99': at(gaps, 0.99),
    'longest frame': at(gaps, 1),
    'work p50': at(work, 0.5),
    'work p95': at(work, 0.95),
    'pointer to drawn p95': late.length ? at(late, 0.95) : '',
  }
}

async function open({ doc, hub }) {
  const took = await page.evaluate(async (doc) => {
    const from = performance.now()
    window.untangle.store.load(doc)
    window.untangle.fit()
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    return performance.now() - from
  }, doc)
  await page.waitForTimeout(1500)
  // Where to press to pick up the busiest node, clear of its ports.
  const spot = await page.evaluate((hub) => {
    const ws = window.untangle
    const n = ws.doc.nodes[hub]
    const p = ws.view.toScreen({ x: n.x + n.w / 2, y: n.y + 14 })
    const box = ws.host.getBoundingClientRect()
    return { x: box.x + p.x, y: box.y + p.y }
  }, hub)
  return { spot, took: Math.round(took) }
}

const circle = (spot, r) => (i) =>
  page.mouse.move(spot.x + r * Math.sin(i / 9), spot.y + r * (1 - Math.cos(i / 9)))

async function drag(name, spot, seconds) {
  await page.mouse.move(spot.x, spot.y)
  await page.mouse.down()
  await record(name, seconds, circle(spot, 160))
  await page.mouse.up()
  await page.waitForTimeout(700)
}

async function panAndZoom(name, seconds) {
  await page.mouse.move(960, 560)
  await record(`${name}, pan`, seconds, (i) =>
    page.mouse.wheel(24 * Math.cos(i / 12), 24 * Math.sin(i / 12)),
  )
  await page.keyboard.down('Control')
  await record(`${name}, zoom`, seconds, (i) => page.mouse.wheel(0, i % 60 < 30 ? -40 : 40))
  await page.keyboard.up('Control')
  // Pictures are drawn again at the new size once zooming stops.
  await record(`${name}, after zooming`, 1, () => page.waitForTimeout(50))
}

const small = workspace(50, 100)
const { spot } = await open(small)
await drag('50 nodes, 100 cables: drag one with 10 cables', spot, 4)
await page.keyboard.press('Control+a')
await drag('50 nodes, 100 cables: drag them all', spot, 3)

// Idle: nothing may run or draw.
await page.waitForTimeout(1500)
const idle = await page.evaluate(async () => {
  Object.assign(window.bench, { work: [], draws: 0 })
  await new Promise((r) => setTimeout(r, 5000))
  return { frames: window.bench.work.length, 'draw calls': window.bench.draws }
})

await open(workspace(250, 500))
await panAndZoom('250 nodes, 500 cables', 3)
const large = await open(workspace(1000, 2000))
await panAndZoom('1000 nodes, 2000 cables', 3)
await open(workspace(1000, 2000)).then(({ spot }) =>
  drag('1000 nodes, 2000 cables: drag one with 10 cables', spot, 3),
)
console.table(rows)
console.log('Idle for 5 s:', idle)
console.log(`Opening 1000 nodes and 2000 cables: ${large.took} ms`)

await browser.close()
await server.close()
process.exit(0)
