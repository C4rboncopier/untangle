import { expect, test } from './table'

test('a cable dragged from one port to another connects them', async ({ table, page }) => {
  await table.load({ A: [200, 200], B: [700, 400] })
  const to = await table.port('B', 'left')
  // Let go beside the port, not on it: the port draws the plug in.
  await table.drag(await table.port('A', 'right'), { x: to.x - 12, y: to.y + 8 })
  expect(await table.wires()).toEqual(['A > B'])
  await table.rest()
  const end = await page.evaluate(() => {
    const { world, doc } = window.untangle
    return world.end(doc.cableOrder[0], 1)
  })
  expect(end).toMatchObject({ x: 700, y: 452 })
})

test('a cable drawn from an input still runs from output to input', async ({ table }) => {
  await table.load({ A: [200, 200], B: [700, 400] })
  await table.drag(await table.port('B', 'left'), await table.port('A', 'right'))
  expect(await table.wires()).toEqual(['A > B'])
})

test('a port that does not fit says why and changes nothing', async ({ table, page }) => {
  await table.load({ A: [200, 200], B: [700, 400] })
  const before = await table.doc()
  await table.hold(await table.port('A', 'right'), await table.port('B', 'right'))
  await expect(page.locator('.hint')).toHaveText('Both ends are outputs')
  await page.mouse.up()
  await expect(page.locator('.hint')).toHaveCount(0)
  expect(await table.doc()).toEqual(before)
})

test('a cable dropped on the empty table offers nodes to connect to', async ({ table, page }) => {
  await table.load({ A: [200, 200] })
  await table.drag(await table.port('A', 'right'), { x: 760, y: 420 })
  await page.getByRole('menuitem', { name: 'Database' }).click()
  await page.keyboard.press('Enter')
  expect(await table.wires()).toEqual(['A > Database'])
  await page.keyboard.press('Control+z')
  expect(Object.keys((await table.doc()).nodes)).toHaveLength(1)
})

test('Escape in that menu takes the loose cable away', async ({ table, page }) => {
  await table.load({ A: [200, 200] })
  await table.drag(await table.port('A', 'right'), { x: 760, y: 420 })
  await expect(page.getByRole('menuitem', { name: 'Database' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)
  expect(await page.evaluate(() => [...window.untangle.world.ids()].length)).toBe(0)
})

test('pulling a plug away disconnects, and undo plugs it back', async ({ table, page }) => {
  await table.load({ A: [200, 200], B: [700, 400] }, [['A', 'B']])
  await table.drag(await table.port('B', 'left', 8), { x: 560, y: 620 })
  expect(await table.wires()).toEqual([])
  await page.keyboard.press('Control+z')
  expect(await table.wires()).toEqual(['A > B'])
})

test('a plug can be moved to another node', async ({ table }) => {
  await table.load({ A: [200, 200], B: [700, 400], C: [700, 600] }, [['A', 'B']])
  await table.drag(await table.port('B', 'left', 8), await table.port('C', 'left'))
  expect(await table.wires()).toEqual(['A > C'])
})

test('a plug let go near its own port goes back', async ({ table, page }) => {
  await table.load({ A: [200, 200], B: [700, 400] }, [['A', 'B']])
  const plug = await table.port('B', 'left', 8)
  await table.drag(plug, { x: plug.x - 14, y: plug.y + 10 })
  expect(await table.wires()).toEqual(['A > B'])
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled()
})

for (const [place, over] of [
  ['a port that refuses it', 'port'],
  ['a refusing port that has a plug', 'port in use'],
  ['the middle of a node', 'node'],
] as const) {
  test(`a plug let go on ${place} goes back`, async ({ table, page }) => {
    await table.load({ A: [200, 200], B: [700, 200], C: [700, 460], D: [200, 460] }, [
      ['A', 'B'],
      ...(over === 'port in use' ? ([['D', 'C']] as [string, string][]) : []),
    ])
    const wires = await table.wires()
    const to = over === 'node' ? await table.title('C') : await table.port('C', 'left')
    await table.drag(await table.port('A', 'right', 8), to)
    expect(await table.wires()).toEqual(wires)
    await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled()
    await table.rest()
    const { x, y } = await page.evaluate(() => {
      const ws = window.untangle
      const at = ws.world.end(ws.doc.cableOrder[0], 0)!
      return ws.view.toScreen(at)
    })
    const home = await table.port('A', 'right')
    const top = await page.evaluate(() => window.untangle.host.getBoundingClientRect().y)
    expect(Math.hypot(x - home.x, y + top - home.y)).toBeLessThan(1)
  })
}

test('a new cable let go on a refusing port that has a plug goes away', async ({ table, page }) => {
  await table.load({ A: [200, 200], B: [600, 400], C: [1000, 200] }, [['B', 'C']])
  await table.drag(await table.port('A', 'right'), await table.port('B', 'right'))
  await expect(page.getByRole('menu')).toHaveCount(0)
  expect(await table.wires()).toEqual(['B > C'])
  expect(await page.evaluate(() => window.untangle.draft)).toBeNull()
})

test('two nodes can be connected without a pointer', async ({ table, page }) => {
  await table.load({ A: [200, 200], B: [700, 400] })
  await page.keyboard.press('c')
  await page.keyboard.type('a, out')
  await page.keyboard.press('Enter')
  await page.keyboard.type('b')
  await page.keyboard.press('Enter')
  expect(await table.wires()).toEqual(['A > B'])
})

test('a cable stays where it is pulled, and undo brings it back', async ({ table, page }) => {
  await table.load({ A: [200, 200], B: [800, 200] }, [['A', 'B']])
  const before = await table.cable()
  await table.drag(before, { x: before.x, y: before.y + 180 }, 20)
  await table.rest()
  const after = await table.cable()
  // The place it was let go is still on the cable, give or take. Some browsers fit this whole pull
  // into a few frames, which counts as a flick. The physics tests measure it more closely.
  const off = await page.evaluate(
    (at) => {
      const ws = window.untangle
      const box = ws.host.getBoundingClientRect()
      const p = ws.view.toWorld({ x: at.x - box.x, y: at.y - box.y })
      const [id] = Object.keys(ws.doc.connections)
      return Math.min(...ws.world.curve(id, 8).map((q) => Math.hypot(q.x - p.x, q.y - p.y)))
    },
    { x: before.x, y: before.y + 180 },
  )
  expect(off).toBeLessThan(30)
  await page.waitForTimeout(400)
  expect(await table.cable()).toEqual(after)
  await page.keyboard.press('Control+z')
  await table.rest()
  const back = await table.cable()
  expect(Math.abs(back.y - before.y)).toBeLessThan(1)
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled()
})

test('moving a node never moves another, however far its cable is pulled', async ({ table }) => {
  await table.load({ A: [100, 200], B: [500, 200] }, [['A', 'B']])
  const at = await table.title('A')
  await table.drag(at, { x: at.x + 40, y: at.y + 520 })
  await table.rest()
  expect(await table.node('B')).toMatchObject({ x: 500, y: 200 })
})

test('a clip holds a cable, can be moved, and survives undo', async ({ table, page }) => {
  await table.load({ A: [200, 200], B: [800, 200] }, [['A', 'B']])
  const clips = async () => Object.values((await table.doc()).connections)[0].cable.clips
  const middle = await table.cable()
  await table.doubleClick(middle)
  expect(await clips()).toHaveLength(1)
  await table.drag(middle, { x: middle.x, y: middle.y + 150 })
  await table.rest()
  const [clip] = await clips()
  expect(clip.y).toBeGreaterThan(350)
  const gap = await page.evaluate((at) => window.untangle.world.nearest(at, 50)!.distance, {
    x: clip.x,
    y: clip.y,
  })
  expect(gap).toBeLessThan(0.5)
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Control+z')
  expect(await clips()).toHaveLength(0)
  await page.keyboard.press('Control+Shift+z')
  await page.keyboard.press('Control+Shift+z')
  expect(await clips()).toEqual([clip])
})

test('a cable joins a bundle through one of its cables or its tie', async ({ table, page }) => {
  await table.load(
    { A: [100, 150], B: [100, 300], C: [100, 450], X: [900, 150], Y: [900, 300], Z: [900, 450] },
    [
      ['A', 'X'],
      ['B', 'Y'],
      ['C', 'Z'],
    ],
  )
  await table.click(await table.cable(0))
  await table.click(await table.cable(2), true)
  await page.keyboard.press('b')
  await table.rest()
  const only = async () => {
    const all = Object.values((await table.doc()).bundles)
    expect(all).toHaveLength(1)
    return all[0]
  }
  const pair = await only()
  expect(pair.members).toHaveLength(2)
  const loose = Object.keys((await table.doc()).connections).find(
    (id) => !pair.members.includes(id),
  )
  const select = (ids: (string | undefined)[]) =>
    page.evaluate((ids) => window.untangle.select(ids as string[]), ids)

  for (const partner of [pair.members[0], pair.ties[0].id]) {
    await select([loose, partner])
    await page.keyboard.press('b')
    await table.rest()
    const now = await only()
    expect(now.id).toBe(pair.id)
    expect(now.ties).toEqual(pair.ties)
    // The middle cable takes the middle lane.
    expect(now.members).toEqual([pair.members[0], loose, pair.members[1]])
    await page.keyboard.press('Control+z')
    expect((await only()).members).toEqual(pair.members)
  }
})

test('bundled cables run side by side and stay separate connections', async ({ table, page }) => {
  await table.load(
    { A: [100, 150], B: [100, 300], C: [100, 450], X: [900, 150], Y: [900, 300], Z: [900, 450] },
    [
      ['A', 'X'],
      ['B', 'Y'],
      ['C', 'Z'],
    ],
  )
  for (let i = 0; i < 3; i++) await table.click(await table.cable(i), i > 0)
  await expect(page.getByRole('heading', { name: '3 cables' })).toBeVisible()
  await page.keyboard.press('b')
  await table.rest()
  const { bundles } = await table.doc()
  const [bundle] = Object.values(bundles)
  expect(bundle.members).toHaveLength(3)
  expect(await table.wires()).toEqual(['A > X', 'B > Y', 'C > Z'])

  expect(bundle.ties).toHaveLength(2)
  const [tie, other] = bundle.ties
  const middle = (tie.x + other.x) / 2
  for (const x of [tie.x, middle, other.x]) {
    const lanes = await page.evaluate(
      ({ ids, x }) =>
        ids.map((id) => {
          const curve = window.untangle.world.curve(id, 6)
          return curve.reduce((a, b) => (Math.abs(a.x - x) < Math.abs(b.x - x) ? a : b)).y
        }),
      { ids: bundle.members, x },
    )
    expect(lanes[1] - lanes[0]).toBeGreaterThan(8)
    expect(lanes[1] - lanes[0]).toBeLessThan(10)
    expect(lanes[2] - lanes[1]).toBeGreaterThan(8)
    expect(lanes[2] - lanes[1]).toBeLessThan(10)
  }

  const at = await table.toScreen(tie)
  await table.drag(at, { x: at.x, y: at.y + 120 })
  await table.rest()
  const moved = Object.values((await table.doc()).bundles)[0].ties[0]
  expect(moved.y - tie.y).toBeCloseTo(120, 0)
})
