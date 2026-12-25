import { readFile } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import { expect, type Table, test } from './table'

const menu = async (page: Page, item: string) => {
  await page.locator('.workspace-name').click()
  await page.getByRole('menuitem', { name: item }).click()
}
/** Waits for the save to be on disk, not just scheduled. */
const saved = (page: Page) =>
  expect
    .poll(() => page.evaluate(() => window.untangle.session.state.getState().saving))
    .toBe('saved')
const reload = async (table: Table) => {
  await table.page.reload()
  await table.page.locator('.topbar').waitFor()
  await table.rest()
}
/** Everything but the save time and the view. */
const contents = async (table: Table) => {
  const { updatedAt: _, viewport: __, ...rest } = await table.doc()
  return rest
}
const chain = { A: [80, 200], B: [420, 200], C: [760, 200] } satisfies Record<
  string,
  [number, number]
>

test('clips, ties and the shape of cables survive a reload', async ({ table, page }) => {
  await table.load({ ...chain, D: [420, 420] }, [
    ['A', 'B'],
    ['A', 'D'],
    ['B', 'C'],
  ])
  await page.evaluate(() => {
    const ws = window.untangle
    ws.select(ws.doc.cableOrder.slice(0, 2))
  })
  await page.keyboard.press('b')
  await table.rest()
  const middle = await table.cable(2)
  await table.drag(middle, { x: middle.x, y: middle.y + 90 })
  await table.rest()
  await table.doubleClick(await table.cable(2))
  await table.rest()
  await saved(page)
  const before = await contents(table)
  expect(Object.keys(before.bundles)).toHaveLength(1)
  expect(Object.values(before.connections).flatMap((c) => c.cable.clips)).toHaveLength(1)

  await reload(table)
  expect(await contents(table)).toEqual(before)
  // Files open asleep: nothing may move by itself.
  await page.waitForTimeout(400)
  expect(await contents(table)).toEqual(before)
})

test('exporting and opening the file gives the same workspace', async ({ table, page }) => {
  await table.load(chain, [
    ['A', 'B'],
    ['B', 'C'],
  ])
  const before = await contents(table)
  const download = page.waitForEvent('download')
  await menu(page, 'Export as a file')
  const file = await download
  expect(file.suggestedFilename()).toBe('Test.untangle.json')
  const path = await file.path()
  expect(JSON.parse(await readFile(path, 'utf8'))).toMatchObject({ schema: 1, name: 'Test' })

  await menu(page, 'New workspace')
  await expect.poll(async () => Object.keys((await table.doc()).nodes).length).toBe(0)
  const chooser = page.waitForEvent('filechooser')
  await menu(page, 'Open a file')
  await (await chooser).setFiles(path)
  await expect.poll(async () => (await table.doc()).name).toBe('Test')
  const { id: _, ...after } = await contents(table)
  const { id: __, ...expected } = before
  expect(after).toEqual(expected)
})

test('a file that is not a workspace is refused, and work stays', async ({ table, page }) => {
  await table.load(chain)
  const chooser = page.waitForEvent('filechooser')
  await menu(page, 'Open a file')
  await (await chooser).setFiles({
    name: 'notes.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"hello":1}'),
  })
  await expect(page.getByText('This is not an Untangle file.')).toBeVisible()
  expect(Object.keys((await table.doc()).nodes)).toHaveLength(3)
})

test('workspaces can be renamed, switched and deleted', async ({ table, page }) => {
  await table.load(chain)
  await menu(page, 'Rename')
  const field = page.getByRole('textbox', { name: 'Workspace name' })
  await expect(field).toBeFocused()
  await field.fill('Home network')
  await field.press('Enter')
  await expect(page.getByRole('heading', { name: 'Home network' })).toBeVisible()

  await menu(page, 'New workspace')
  await expect(page.getByRole('heading', { name: 'Untitled' })).toBeVisible()
  await menu(page, 'All workspaces')
  const dialog = page.getByRole('dialog')
  const list = dialog.getByRole('list', { name: 'Saved in this browser' }).getByRole('listitem')
  await expect(list).toHaveCount(2)
  await expect(dialog.getByRole('button', { name: 'New workspace' })).toBeFocused()
  await dialog.getByRole('button', { name: /^Home network/ }).click()
  await expect.poll(async () => Object.keys((await table.doc()).nodes).length).toBe(3)

  await menu(page, 'All workspaces')
  await dialog.getByRole('button', { name: 'Delete Untitled' }).click()
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(list).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await reload(table)
  await expect(page.getByRole('heading', { name: 'Home network' })).toBeVisible()
})

test('untangling can be cancelled, kept and undone', async ({ table, page }) => {
  await table.load(
    { A: [80, 80], B: [900, 90], C: [500, 100], D: [90, 420], E: [880, 440], F: [480, 430] },
    [
      ['A', 'E'],
      ['D', 'B'],
      ['A', 'F'],
      ['D', 'C'],
      ['C', 'E'],
      ['F', 'B'],
    ],
  )
  const before = await contents(table)
  await page.getByRole('button', { name: 'Untangle' }).click()
  const bar = page.getByRole('region', { name: 'Proposed layout' })
  await expect(bar.getByText('Here is a tidier layout.')).toBeVisible()
  await expect(bar.getByRole('button', { name: 'Keep it' })).toBeFocused()
  await table.rest()
  expect(await contents(table)).not.toEqual(before)
  await page.keyboard.press('Escape')
  await expect(bar).toBeHidden()
  await table.rest()
  expect(await contents(table)).toEqual(before)

  await page.getByRole('button', { name: 'Untangle' }).click()
  await bar.getByRole('button', { name: 'Keep it' }).click()
  await table.rest()
  expect(await contents(table)).not.toEqual(before)
  await page.keyboard.press('Control+z')
  await table.rest()
  expect(await contents(table)).toEqual(before)
})

test('layout can be stopped while it is being worked out', async ({ table, page }) => {
  await table.load(chain, [['A', 'B']])
  const before = await contents(table)
  await page.route('**/elk-worker*', () => {})
  await page.getByRole('button', { name: 'Untangle' }).click()
  await expect(page.getByText('Working out a layout for 3 nodes')).toBeVisible()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByRole('region', { name: 'Proposed layout' })).toBeHidden()
  expect(await contents(table)).toEqual(before)
  await expect(page.getByRole('button', { name: 'Untangle' })).toBeEnabled()
})

test('an image of the workspace can be exported', async ({ table, page }) => {
  await table.load(chain, [
    ['A', 'B'],
    ['B', 'C'],
  ])
  const download = page.waitForEvent('download')
  await menu(page, 'Export as an image')
  const file = await download
  expect(file.suggestedFilename()).toBe('Test.png')
  const bytes = await readFile(await file.path())
  expect(bytes.subarray(1, 4).toString()).toBe('PNG')
  // Three nodes side by side: clearly wider than tall, and not blank.
  expect(bytes.readUInt32BE(16)).toBeGreaterThan(bytes.readUInt32BE(20) * 2)
  expect(bytes.length).toBeGreaterThan(8000)
})

test('the overview points out loops and loose nodes, and selects them', async ({ table, page }) => {
  await table.load({ ...chain, D: [420, 420] }, [
    ['A', 'B'],
    ['B', 'C'],
    ['C', 'A'],
  ])
  await menu(page, 'Overview')
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: /^D\s*1/ }).click()
  await expect(dialog).toBeHidden()
  expect(await page.evaluate(() => [...window.untangle.selected])).toEqual([
    (await table.node('D')).id,
  ])
  await menu(page, 'Overview')
  await dialog.getByRole('button', { name: /A, .*and .*3/ }).click()
  expect(await page.evaluate(() => window.untangle.selected.size)).toBe(3)
})

test('an example opens from the empty table and is a workspace of its own', async ({
  table,
  page,
}) => {
  await page.getByRole('button', { name: /^Office network/ }).click()
  await expect(page.getByRole('heading', { name: 'Office network' })).toBeVisible()
  await table.rest()
  expect(Object.keys((await table.doc()).bundles)).toHaveLength(1)
  await saved(page)
  await reload(table)
  await expect(page.getByRole('heading', { name: 'Office network' })).toBeVisible()
})
