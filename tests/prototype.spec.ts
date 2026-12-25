import { expect, type Page, test } from '@playwright/test'

type Proto = {
  world: {
    curve(id: string, samples: number): { x: number; y: number }[]
    path(id: string): { x: number; y: number }[]
    awakeCount: number
  }
  boxes: { x: number; y: number }[]
  links: { id: string; ends: { box: number; port: number }[] }[]
  portAt(ref: { box: number; port: number }): { x: number; y: number }
}
declare const proto: Proto

const middle = (page: Page, id: string) =>
  page.evaluate((id) => {
    const c = proto.world.curve(id, 4)
    return c[Math.floor(c.length / 2)]
  }, id)
const port = (page: Page, box: number, p: number) =>
  page.evaluate(([box, port]) => proto.portAt({ box, port }), [box, p] as const)
const atRest = (page: Page) => page.waitForFunction(() => proto.world.awakeCount === 0)
const distanceTo = (page: Page, id: string, p: { x: number; y: number }) =>
  page.evaluate(
    ([id, p]) => Math.min(...proto.world.curve(id, 8).map((q) => Math.hypot(q.x - p.x, q.y - p.y))),
    [id, p] as const,
  )

test.beforeEach(async ({ page }) => {
  await page.goto('/prototype.html')
  await page.waitForFunction(() => 'proto' in window)
})

test('a cable pulled aside stays where it is left', async ({ page }) => {
  const from = await middle(page, 'a')
  const to = { x: from.x + 10, y: from.y + 180 }
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 20 })
  await page.mouse.up()
  await atRest(page)
  // Some browsers fit the whole pull into a few frames, which counts as a flick.
  expect(await distanceTo(page, 'a', to)).toBeLessThan(30)
})

test('an unplugged cable seats in the port it is brought near', async ({ page }) => {
  const from = await port(page, 1, 1)
  const to = await port(page, 1, 2)
  await page.mouse.move(from.x - 5, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x - 120, from.y + 90, { steps: 12 })
  await page.mouse.move(to.x - 14, to.y + 4, { steps: 12 })
  await page.mouse.up()
  await atRest(page)
  expect(await page.evaluate(() => proto.links[1].ends[1])).toEqual({ box: 1, port: 2 })
  expect(await distanceTo(page, 'b', to)).toBeLessThan(0.01)
})

test('a cable dropped away from any port returns to where it was', async ({ page }) => {
  const from = await port(page, 1, 0)
  await page.mouse.move(from.x - 5, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x - 60, from.y + 300, { steps: 15 })
  await page.mouse.up()
  await atRest(page)
  expect(await page.evaluate(() => proto.links[0].ends[1])).toEqual({ box: 1, port: 0 })
  expect(await distanceTo(page, 'a', from)).toBeLessThan(0.01)
})

test('cables follow a node without moving any other node', async ({ page }) => {
  const others = await page.evaluate(() =>
    [0, 2, 3].map((i) => [proto.boxes[i].x, proto.boxes[i].y]),
  )
  await page.mouse.move(500, 215)
  await page.mouse.down()
  await page.mouse.move(420, 480, { steps: 15 })
  await page.mouse.up()
  await atRest(page)
  const now = await page.evaluate(() => [0, 2, 3].map((i) => [proto.boxes[i].x, proto.boxes[i].y]))
  expect(now).toEqual(others)
  expect(await distanceTo(page, 'c', await port(page, 1, 3))).toBeLessThan(0.01)
})
