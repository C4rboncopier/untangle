import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, test } from './table'

async function problems(page: Page) {
  // Colors halfway through a fade are not the ones people read. A panel that was only just added has
  // no animation yet, just the mark that one is about to start.
  await page.waitForFunction(
    () =>
      !document.querySelector('[data-starting-style], [data-ending-style]') &&
      document.getAnimations().every((a) => a.playState === 'finished' && !a.pending),
  )
  const { violations } = await new AxeBuilder({ page }).analyze()
  return violations.flatMap(({ id, nodes }) => {
    // Menus open at the end of the page, outside its landmarks. That is how menus work: the button
    // that opens one names it and takes the focus back. Anything else outside a landmark counts.
    const real = nodes.filter((n) => !(id === 'region' && n.html.includes('role="menu"')))
    return real.length > 0 ? [`${id}: ${real.map((n) => n.target.join(' ')).join(', ')}`] : []
  })
}

const dialogs = [
  'commands',
  'connect',
  'settings',
  'shortcuts',
  'workspaces',
  'versions',
  'analysis',
] as const

for (const [theme, highContrast] of [
  ['dark', false],
  ['light', false],
  ['dark', true],
  ['light', true],
] as const) {
  const look = `${theme}${highContrast ? ', high contrast' : ''}`

  test(`the table, panels and menus pass the accessibility checks, ${look}`, async ({
    table,
    page,
  }) => {
    await page.evaluate((look) => window.untangle.settings.setState(look), { theme, highContrast })
    const found: Record<string, string[]> = {}
    const check = async (where: string) => {
      const list = await problems(page)
      if (list.length > 0) found[where] = list
    }
    await check('empty table')
    await page.getByRole('button', { name: /^Shop backend/ }).click()
    await table.rest()
    await table.click(await table.title('Gateway'))
    await check('a node selected')
    await table.click(await table.cable(4))
    await check('a cable selected')
    await page.keyboard.press('o')
    await check('outline')
    await page.keyboard.press('a')
    await check('node library')
    await page.keyboard.press('Escape')
    await page.locator('.workspace-name').click()
    await check('workspace menu')
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Untangle' }).click()
    await page.getByRole('button', { name: 'Keep it' }).waitFor()
    await check('layout proposal')
    expect(found).toEqual({})
  })

  test(`the dialogs pass the accessibility checks, ${look}`, async ({ table, page }) => {
    await page.evaluate((look) => window.untangle.settings.setState(look), { theme, highContrast })
    await page.getByRole('button', { name: /^Shop backend/ }).click()
    await table.rest()
    await table.click(await table.title('Gateway'))
    const found: Record<string, string[]> = {}
    for (const dialog of dialogs) {
      await page.evaluate((dialog) => window.untangle.ui.setState({ dialog }), dialog)
      await page.getByRole('dialog').waitFor()
      const list = await problems(page)
      if (list.length > 0) found[dialog] = list
      await page.evaluate(() => window.untangle.ui.setState({ dialog: null }))
      await page.getByRole('dialog').waitFor({ state: 'hidden' })
    }
    expect(found).toEqual({})
  })
}

test('the workspace menu tells screen readers whether the work is saved', async ({
  table,
  page,
}) => {
  await table.load({ A: [120, 120] })
  await page.locator('.workspace-name').click()
  await expect(page.getByRole('menu')).toHaveAccessibleDescription(/Saved in this browser/)
})

// A 1280 px window at 200% leaves 640 px.
for (const [width, textScale] of [
  [1280, 1.3],
  [1000, 1],
  [640, 1.3],
] as const) {
  test(`the top bar fits a ${width} px window with text at ${textScale}`, async ({
    table,
    page,
  }) => {
    await page.setViewportSize({ width, height: 400 })
    await table.load({ A: [120, 120], B: [120, 300] })
    await page.evaluate((textScale) => {
      const ws = window.untangle
      ws.settings.setState({ textScale })
      ws.store.transact('Rename workspace', (d) => {
        d.name = 'A workspace with a name that is far too long for this bar'
      })
      // The widest the bar gets.
      ws.session.state.setState({ saving: 'failed' })
    }, textScale)
    await expect(page.getByRole('button', { name: /Not saved/ })).toBeInViewport({ ratio: 1 })
    const outside = await page.locator('.topbar').evaluate((bar) =>
      [...bar.querySelectorAll('button')]
        .filter((b) => {
          const { left, right } = b.getBoundingClientRect()
          return left < 0 || right > innerWidth
        })
        .map((b) => b.textContent || b.ariaLabel),
    )
    expect(outside).toEqual([])
    for (const name of ['Add node', 'Untangle', 'Settings']) {
      await expect(page.getByRole('button', { name })).toBeInViewport({ ratio: 1 })
    }
  })
}

test('the Untangle bar uses the width of a narrow window', async ({ table, page }) => {
  await page.setViewportSize({ width: 640, height: 400 })
  await page.evaluate(() => window.untangle.settings.setState({ textScale: 1.3 }))
  await page.getByRole('button', { name: /^Shop backend/ }).click()
  await table.rest()
  await page.getByRole('button', { name: 'Untangle' }).click()
  await page.getByRole('button', { name: 'Keep it' }).waitFor()
  const bar = (await page.locator('.layout-bar').boundingBox())!
  expect(bar.height).toBeLessThan(90)
  expect(Math.abs(bar.x + bar.width / 2 - 320)).toBeLessThan(2)
})
