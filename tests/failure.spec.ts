import { expect, test } from '@playwright/test'

test('without WebGL the page says what is wrong and what to do', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string) {
      return kind.startsWith('webgl') ? null : original.apply(this, [kind] as never)
    } as typeof original
    // Pixi asks here first.
    OffscreenCanvas.prototype.getContext = () => null
  })
  await page.goto('/')
  await expect(page.getByText(/needs WebGL/)).toBeVisible()
})
