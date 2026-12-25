import { CanvasSource, ImageSource, Sprite, Texture } from 'pixi.js'

type Paint = (ctx: CanvasRenderingContext2D) => void

/** A sprite painted with the 2D canvas. Used for anything with text, so it stays sharp. */
export class Drawn extends Sprite {
  /** Texture px per world px of the current picture. */
  drawnScale = 0
  private readonly picture = document.createElement('canvas')

  constructor() {
    super()
    // Half a pixel off would blur every letter.
    this.roundPixels = true
  }

  /** Paints a picture `w` by `h` world px, with its origin moved in by `margin`. */
  paint(w: number, h: number, margin: number, scale: number, paint: Paint): void {
    const width = Math.max(1, Math.ceil((w + margin * 2) * scale))
    const height = Math.max(1, Math.ceil((h + margin * 2) * scale))
    const resized = this.picture.width !== width || this.picture.height !== height
    this.picture.width = width
    this.picture.height = height
    // Painted in memory: copying many small pictures from one graphics context to another stalls the
    // browser for up to 75 ms.
    const ctx = this.picture.getContext('2d', { willReadFrequently: true })!
    ctx.setTransform(scale, 0, 0, scale, margin * scale, margin * scale)
    paint(ctx)
    if (resized || scale !== this.drawnScale || this.texture === Texture.EMPTY) {
      const old = this.texture
      // Not a CanvasSource: that one divides the size by the scale and multiplies it back. When
      // rounding leaves a hair of difference, it resizes the canvas, which erases the picture.
      const source = new ImageSource({ resource: this.picture, resolution: scale })
      source.autoGarbageCollect = false
      this.texture = new Texture({ source })
      if (old !== Texture.EMPTY) old.destroy(true)
    } else this.texture.source.update()
    this.pivot.set(margin, margin)
    this.drawnScale = scale
  }

  override destroy(): void {
    const { texture } = this
    super.destroy()
    if (texture !== Texture.EMPTY) texture.destroy(true)
  }
}

/** A small fixed picture shared by many sprites, tinted and turned as needed. */
export function stamp(w: number, h: number, paint: Paint): Texture {
  const scale = 6
  const canvas = document.createElement('canvas')
  canvas.width = w * scale
  canvas.height = h * scale
  const ctx = canvas.getContext('2d')!
  ctx.setTransform(scale, 0, 0, scale, (w / 2) * scale, (h / 2) * scale)
  paint(ctx)
  return new Texture({
    source: new CanvasSource({ resource: canvas, resolution: scale, autoGenerateMipmaps: true }),
  })
}
