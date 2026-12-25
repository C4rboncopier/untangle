import { test as base } from '@playwright/test'
import { expect, Table, test } from './table'

test('nothing runs while nothing moves', async ({ table, page }) => {
  await table.load({ A: [500, 200], B: [860, 200] }, [['A', 'B']])
  // Longer than any fade, and than the wait before text is redrawn.
  await page.waitForTimeout(600)
  const frames = await page.evaluate(async () => {
    let frames = 0
    const real = window.requestAnimationFrame
    window.requestAnimationFrame = (run) => {
      frames++
      return real.call(window, run)
    }
    await new Promise((r) => setTimeout(r, 1000))
    window.requestAnimationFrame = real
    return frames
  })
  expect(frames).toBe(0)
})

base('deleted cables and nodes give their graphics memory back', async ({ page }) => {
  await page.addInitScript(() => {
    const gl = WebGL2RenderingContext.prototype
    const { createBuffer, deleteBuffer, createTexture, deleteTexture } = gl
    const held = { buffers: 0, textures: 0 }
    Object.assign(window, { held })
    gl.createBuffer = function () {
      held.buffers++
      return createBuffer.call(this)
    }
    gl.deleteBuffer = function (it) {
      if (it) held.buffers--
      deleteBuffer.call(this, it)
    }
    gl.createTexture = function () {
      held.textures++
      return createTexture.call(this)
    }
    gl.deleteTexture = function (it) {
      if (it) held.textures--
      deleteTexture.call(this, it)
    }
  })
  const table = new Table(page)
  await table.open()
  await table.load({ A: [500, 200], B: [860, 200], C: [860, 420] }, [['A', 'B']])
  const held = () => page.evaluate(() => ({ ...(window as unknown as { held: object }).held }))
  const before = await held()

  await table.load({ A: [500, 200], B: [860, 200], C: [860, 420], D: [500, 420] }, [
    ['A', 'B'],
    ['A', 'C'],
    ['B', 'C'],
  ])
  await page.waitForTimeout(300)
  expect(await held()).not.toEqual(before)
  await table.load({ A: [500, 200], B: [860, 200], C: [860, 420] }, [['A', 'B']])
  await page.waitForTimeout(300)
  expect(await held()).toEqual(before)
})

base('moving a node redraws its own cables, not all the others', async ({ page }) => {
  await page.addInitScript(() => {
    const gl = WebGL2RenderingContext.prototype
    const { bufferSubData } = gl
    Object.assign(window, { uploads: 0 })
    gl.bufferSubData = function (this: WebGL2RenderingContext, ...args: unknown[]) {
      ;(window as unknown as { uploads: number }).uploads++
      return (bufferSubData as (...a: unknown[]) => void).apply(this, args)
    } as typeof bufferSubData
  })
  const table = new Table(page)
  await table.open()
  const uploadsPerMove = async (others: number) => {
    const nodes: Record<string, [number, number]> = { A: [300, 100], B: [600, 100] }
    const wires: [string, string][] = [['A', 'B']]
    for (let i = 0; i < others; i++) {
      nodes[`C${i}`] = [100 + (i % 6) * 190, 300 + Math.floor(i / 6) * 80]
      if (i % 6 > 0) wires.push([`C${i - 1}`, `C${i}`])
    }
    await table.load(nodes, wires)
    await page.waitForTimeout(300)
    return page.evaluate(async () => {
      const ws = window.untangle
      const count = window as unknown as { uploads: number }
      const id = Object.values(ws.doc.nodes).find((n) => n.name === 'A')!.id
      ws.store.begin('Move')
      count.uploads = 0
      for (let i = 0; i < 10; i++) {
        ws.store.preview((d) => {
          d.nodes[id].y += 2
        })
        await new Promise((r) => requestAnimationFrame(r))
      }
      const { uploads } = count
      ws.store.commit()
      return uploads / 10
    })
  }
  const alone = await uploadsPerMove(0)
  expect(alone).toBeGreaterThan(0)
  expect(await uploadsPerMove(30)).toBeLessThan(alone * 1.5)
})
