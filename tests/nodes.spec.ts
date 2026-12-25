import { expect, test } from './table'

test('double-clicking the table adds a node, ready to be named', async ({ table, page }) => {
  await table.doubleClick({ x: 400, y: 300 })
  await page.keyboard.type('Web client')
  await page.keyboard.press('Enter')
  // Moving straight on must not lose the first name.
  await table.doubleClick({ x: 800, y: 420 })
  await page.keyboard.type('Gateway')
  await page.keyboard.press('Enter')
  const { nodes } = await table.doc()
  expect(Object.values(nodes).map((n) => n.name)).toEqual(['Web client', 'Gateway'])
})

test('dragging a node is one step to undo', async ({ table, page }) => {
  await table.load({ A: [200, 200], B: [700, 500] })
  const at = await table.title('A')
  await table.drag(at, { x: at.x + 130, y: at.y + 90 }, 25)
  expect(await table.node('A')).toMatchObject({ x: 330, y: 290 })
  expect(await table.node('B')).toMatchObject({ x: 700, y: 500 })
  await page.keyboard.press('Control+z')
  expect(await table.node('A')).toMatchObject({ x: 200, y: 200 })
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled()
  await page.keyboard.press('Control+Shift+z')
  expect(await table.node('A')).toMatchObject({ x: 330, y: 290 })
})

function distanceToLine([x, y]: number[], line: number[][]): number {
  return Math.min(
    ...line.slice(1).map(([bx, by], i) => {
      const [ax, ay] = line[i]
      const [dx, dy] = [bx - ax, by - ay]
      const t = ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)
      const near = Math.min(1, Math.max(0, t))
      return Math.hypot(ax + dx * near - x, ay + dy * near - y)
    }),
  )
}

test('moving both ends of a cable keeps the shape it was given', async ({ table, page }) => {
  await table.load({ A: [200, 200], B: [700, 200] }, [['A', 'B']])
  const middle = await table.cable()
  await table.drag(middle, { x: middle.x, y: middle.y + 150 }, 15)
  await table.rest()
  const shape = () =>
    page.evaluate(() => {
      const { world, doc } = window.untangle
      const curve = world.curve(doc.cableOrder[0], 2)
      return curve.map((p) => [Math.round(p.x - curve[0].x), Math.round(p.y - curve[0].y)])
    })
  const before = await shape()
  await page.keyboard.press('Control+a')
  const at = await table.title('A')
  await table.drag(at, { x: at.x + 90, y: at.y + 200 }, 15)
  expect(await table.node('B')).toMatchObject({ x: 790, y: 400 })
  expect(await shape()).toEqual(before)
  await page.keyboard.press('Control+z')
  await table.rest()
  expect(await table.node('B')).toMatchObject({ x: 700, y: 200 })
  // Saved shapes are compact, so the line comes back to within a pixel. The points along it may
  // be spaced differently, so each is measured to the line and not to its counterpart.
  const back = await shape()
  for (const p of before) expect(distanceToLine(p, back)).toBeLessThan(1.5)
})

test('Escape puts back a node that is being dragged', async ({ table, page }) => {
  await table.load({ A: [200, 200] })
  const at = await table.title('A')
  await table.hold(at, { x: at.x + 100, y: at.y })
  await page.keyboard.press('Escape')
  await page.mouse.up()
  expect(await table.node('A')).toMatchObject({ x: 200, y: 200 })
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled()
})

test('zooming keeps what is under the pointer in place', async ({ table, page }) => {
  await table.load({ A: [500, 300] })
  const before = await table.title('A')
  await page.mouse.move(before.x, before.y)
  await page.keyboard.down('Control')
  for (let i = 0; i < 5; i++) await page.mouse.wheel(0, -100)
  await page.keyboard.up('Control')
  await expect.poll(() => page.evaluate(() => window.untangle.view.zoom)).toBeGreaterThan(2)
  const after = await table.title('A')
  expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeLessThan(0.01)
})

test('a box drawn on the table selects nodes, and Delete can be undone', async ({
  table,
  page,
}) => {
  await table.load({ A: [200, 200], B: [200, 400], C: [900, 300] }, [['A', 'C']])
  await table.drag({ x: 150, y: 150 }, { x: 420, y: 560 })
  await expect(page.getByRole('heading', { name: '2 nodes' })).toBeVisible()
  await page.keyboard.press('Delete')
  expect(Object.values((await table.doc()).nodes).map((n) => n.name)).toEqual(['C'])
  expect(await table.wires()).toEqual([])
  await page.keyboard.press('Control+z')
  expect(Object.keys((await table.doc()).nodes)).toHaveLength(3)
  expect(await table.wires()).toEqual(['A > C'])
})

test('a node can be dragged in from the library', async ({ table, page }) => {
  await page.getByRole('button', { name: 'Add node' }).click()
  const entry = await page.getByRole('button', { name: 'Database' }).boundingBox()
  await table.drag({ x: entry!.x + 40, y: entry!.y + 10 }, { x: 640, y: 420 })
  const node = await table.node('Database')
  const at = await table.toScreen({ x: node.x + node.w / 2, y: node.y + node.h / 2 })
  expect(Math.hypot(at.x - 640, at.y - 420)).toBeLessThan(2)
  expect(Object.keys((await table.doc()).nodes)).toHaveLength(1)
})

test('a locked node stays put', async ({ table, page }) => {
  await table.load({ A: [300, 300] })
  const at = await table.title('A')
  await table.click(at)
  await page.keyboard.press('l')
  await table.drag(at, { x: at.x + 100, y: at.y })
  expect(await table.node('A')).toMatchObject({ x: 300, y: 300, locked: true })
})

test('dragging a group label moves its nodes, dragging a member moves only that one', async ({
  table,
  page,
}) => {
  await table.load({ A: [300, 300], B: [300, 450] })
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Control+g')
  await page.keyboard.type('Pair')
  await page.keyboard.press('Enter')
  const label = await table.toScreen({ x: 300, y: 283 })
  await table.drag(label, { x: label.x + 200, y: label.y })
  expect((await table.node('A')).x).toBe(500)
  expect((await table.node('B')).x).toBe(500)
  const a = await table.title('A')
  await table.drag(a, { x: a.x - 100, y: a.y })
  expect((await table.node('A')).x).toBe(400)
  expect((await table.node('B')).x).toBe(500)
})
