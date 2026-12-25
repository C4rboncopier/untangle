// Edits a workspace thousands of times and measures memory after each round, once everything
// unused has been freed: `pnpm bench:memory`. It should level off when the undo history is full.
import { chromium } from '@playwright/test'
import { createServer } from 'vite'

const PORT = 5175
const ROUNDS = 6
const EDITS = 400

const server = await createServer({ server: { port: PORT }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=d3d11'] })
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
page.on('pageerror', (e) => console.log('Error on the page:', String(e)))
// What the graphics card holds is not part of the page's own memory, so count it.
await page.addInitScript(() => {
  const held = { textures: 0, buffers: 0 }
  window.held = held
  for (const [kind, name] of [
    ['Texture', 'textures'],
    ['Buffer', 'buffers'],
  ]) {
    const gl = WebGL2RenderingContext.prototype
    const { [`create${kind}`]: create, [`delete${kind}`]: remove } = gl
    gl[`create${kind}`] = function () {
      held[name]++
      return create.call(this)
    }
    gl[`delete${kind}`] = function (thing) {
      if (thing) held[name]--
      remove.call(this, thing)
    }
  }
})
await page.goto(`http://localhost:${PORT}`)
await page.locator('.topbar').waitFor()

await page.evaluate(async () => {
  const ops = await import('/src/document/ops.ts')
  const { genericNode } = await import('/src/presets/nodes.ts')
  const ws = window.untangle
  const doc = ops.createDoc('Memory')
  const make = (i) =>
    ops.createNode(genericNode, { x: (i % 10) * 270, y: Math.floor(i / 10) * 150 })
  const wire = (d, a, b) => {
    const from = { nodeId: a.id, portId: a.ports[1].id }
    return ops.connect(d, from, { nodeId: b.id, portId: b.ports[0].id }, 'teal')
  }
  const nodes = Array.from({ length: 50 }, (_, i) => make(i))
  for (const n of nodes) ops.addNode(doc, n)
  for (let i = 0; i < 100; i++)
    wire(doc, nodes[i % 50], nodes[(i + 1 + Math.floor(i / 50) * 9) % 50])
  ws.store.load(doc)
  ws.fit()

  const frame = () => new Promise((r) => requestAnimationFrame(r))
  let step = 0
  /** One of each kind of work, leaving the workspace the size it was. */
  window.editing = async (edits) => {
    const until = step + edits
    while (step < until) {
      const at = nodes[step % 50]
      const cables = Object.keys(ws.doc.connections)
      const extra = make(60 + (step % 10))
      ws.store.transact('Add', (d) => {
        ops.addNode(d, extra)
        wire(d, at, extra)
      })
      ws.select([extra.id])
      ws.store.begin('Move')
      for (let i = 0; i < 4; i++) {
        ws.store.preview((d) => ops.moveNodes(d, [at.id], i % 2 ? 40 : -40, 0))
        await frame()
      }
      ws.store.commit()
      const cable = cables[step % cables.length]
      const clip = ws.store.transact('Clip', (d) => ops.addClip(d, cable, { x: at.x, y: at.y }))
      ws.store.transact('Label', (d) => ops.updateConnection(d, cable, { label: `Label ${step}` }))
      ws.select([cable])
      await frame()
      ws.store.undo()
      ws.store.undo()
      ws.store.redo()
      if (step % 20 === 0) ws.view.zoomAt({ x: 900, y: 500 }, step % 40 ? 0.8 : 1.25)
      ws.store.transact('Remove', (d) => {
        ops.removeNodes(d, [extra.id])
        if (clip) ops.removeClip(d, cable, typeof clip === 'string' ? clip : clip.id)
      })
      await frame()
      step += 8
    }
  }
})

const cdp = await page.context().newCDPSession(page)
await cdp.send('Performance.enable')
const rows = []
for (let round = 0; round <= ROUNDS; round++) {
  if (round > 0) await page.evaluate((edits) => window.editing(edits), EDITS)
  await page.waitForTimeout(700)
  for (let i = 0; i < 2; i++) await cdp.send('HeapProfiler.collectGarbage')
  const { metrics } = await cdp.send('Performance.getMetrics')
  const metric = (name) => metrics.find((m) => m.name === name).value
  const sizes = await page.evaluate(() => ({
    connections: Object.keys(window.untangle.doc.connections).length,
    ...window.held,
  }))
  rows.push({
    edits: round * EDITS,
    'memory MB': Number((metric('JSHeapUsedSize') / 1e6).toFixed(1)),
    'page elements': metric('Nodes'),
    listeners: metric('JSEventListeners'),
    ...sizes,
  })
}
console.table(rows)
await browser.close()
await server.close()
process.exit(0)
