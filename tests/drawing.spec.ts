import { expect, test } from './table'

test('painted pictures survive every zoom', async ({ table, page }) => {
  await table.load({})
  const result = await page.evaluate(async () => {
    const path = '/src/render/drawn.ts'
    const { Drawn } = (await import(path)) as typeof import('../src/render/drawn')
    const drawn = new Drawn()
    const blank: string[] = []
    let painted = 0
    for (const screen of [1, 1.25, 1.5, 2]) {
      for (let percent = 20; percent < 300; percent += 5) {
        for (const height of [72, 96, 120, 144]) {
          const scale = (percent / 100) * screen
          // Twice, because a picture of the same size is reused.
          for (const color of ['#123456', '#fedcba']) {
            drawn.paint(160, height, 3, scale, (ctx) => {
              ctx.fillStyle = color
              ctx.fillRect(0, 0, 160, height)
            })
            const canvas = drawn.texture.source.resource as HTMLCanvasElement
            const at = [canvas.width / 2, canvas.height / 2].map(Math.floor)
            const pixel = canvas.getContext('2d')?.getImageData(at[0], at[1], 1, 1).data
            painted++
            if (pixel?.[3] !== 255) blank.push(`${height} px at ${scale.toFixed(3)}`)
          }
        }
      }
    }
    drawn.destroy()
    return { painted, blank: blank.length, such: blank.slice(0, 3) }
  })
  expect(result).toEqual({ painted: 1792, blank: 0, such: [] })
})
