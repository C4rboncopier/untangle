import { expect, test } from '@playwright/test'

/** The finished app, exactly as it would be put on a server, with its content policy on. */
test('the finished app works under its content policy and asks nothing of other sites', async ({
  page,
  baseURL,
}) => {
  const problems: string[] = []
  const elsewhere: string[] = []
  page.on('pageerror', (e) => problems.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
  page.on('request', (r) => {
    if (!r.url().startsWith(baseURL!) && !/^(blob|data):/.test(r.url())) elsewhere.push(r.url())
  })
  await page.goto('/')
  await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveCount(1)

  await page.getByRole('button', { name: /^Shop backend/ }).click()
  await expect(page.getByRole('heading', { name: 'Shop backend' })).toBeVisible()

  // The layout engine: its own worker file.
  await page.getByRole('button', { name: 'Untangle' }).click()
  await page.getByRole('button', { name: 'Keep it' }).click()
  // Menus, dialogs and forms.
  await page.keyboard.press('Control+k')
  await page.getByRole('combobox', { name: 'Find or run' }).fill('Postgres')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('complementary', { name: 'Details' })).toBeVisible()
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('dialog').getByRole('switch', { name: 'Higher contrast' }).click()
  await page.keyboard.press('Escape')
  // Files.
  const download = page.waitForEvent('download')
  await page.keyboard.press('Control+Shift+s')
  await download
  // Saved in the browser, and read back.
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Shop backend' })).toBeVisible()

  expect(problems).toEqual([])
  expect(elsewhere).toEqual([])
})
