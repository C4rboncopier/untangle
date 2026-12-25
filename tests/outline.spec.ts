import { expect, test } from './table'

test('the outline lists nodes and what they connect to, in step with the canvas', async ({
  table,
  page,
}) => {
  await table.load({ A: [500, 200], B: [860, 200], C: [500, 420] }, [
    ['A', 'B'],
    ['B', 'C'],
  ])
  await page.keyboard.press('o')
  const outline = page.getByRole('complementary', { name: 'Outline' })
  const items = outline.getByRole('list', { name: 'Nodes' }).locator('> li')
  await expect(items).toHaveCount(3)
  // Column by column, the way cables run: A, then C below it, then B on the right.
  await expect(items.nth(0).getByRole('listitem')).toHaveText(['Out to B, In'])
  await expect(items.nth(1).getByRole('listitem')).toHaveText(['In from B, Out'])
  await expect(items.nth(2).getByRole('listitem')).toHaveText(['In from A, Out', 'Out to C, In'])

  // From the outline to the canvas.
  await outline.getByRole('button', { name: 'B', exact: true }).click()
  expect(await page.evaluate(() => [...window.untangle.selected])).toEqual([
    (await table.node('B')).id,
  ])
  await expect(page.getByRole('complementary', { name: 'Details' })).toBeVisible()
  // And back.
  await table.click(await table.title('C'))
  await expect(outline.getByRole('button', { name: 'C', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(outline.getByRole('button', { name: 'B', exact: true })).toHaveAttribute(
    'aria-pressed',
    'false',
  )
})

test('a diagram can be built with only the keyboard', async ({ table, page }) => {
  await page.locator('canvas').focus()
  await page.keyboard.press('n')
  await expect(page.getByRole('textbox', { name: 'Node name' })).toBeFocused()
  await page.keyboard.type('First')
  await page.keyboard.press('Enter')
  await page.keyboard.press('n')
  await expect(page.getByRole('textbox', { name: 'Node name' })).toBeFocused()
  await page.keyboard.type('Second')
  await page.keyboard.press('Enter')
  expect(Object.values((await table.doc()).nodes).map((n) => n.name)).toEqual(['First', 'Second'])
})
