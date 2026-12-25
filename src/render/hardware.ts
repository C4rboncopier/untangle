import type { Texture } from 'pixi.js'
import { stamp } from './drawn'

/** Pictures of the small physical parts. White parts take the cable's color as a tint. */
export interface Hardware {
  /** Blunt plug, for the sending end and for undirected cables. Points along +x, from the port. */
  plug: Texture
  /** Pointed plug for the receiving end. Its tip aims into the port. */
  arrowPlug: Texture
  clip: Texture
  tie: Texture
}

/** Where on the plug picture the port sits, as a share of its width. */
export const PLUG_ANCHOR = 0.5

export function createHardware(): Hardware {
  const strain = (ctx: CanvasRenderingContext2D) => {
    ctx.fillStyle = '#c4c4c4'
    ctx.beginPath()
    ctx.roundRect(12, -4.2, 6, 8.4, 1.4)
    ctx.fill()
    ctx.fillStyle = '#8f8f8f'
    ctx.fillRect(14.4, -4.2, 1.1, 8.4)
  }
  return {
    plug: stamp(40, 16, (ctx) => {
      strain(ctx)
      ctx.fillStyle = '#ffffff'
      ctx.beginPath()
      ctx.roundRect(-5, -6, 18, 12, 2)
      ctx.fill()
      ctx.fillStyle = '#a6a6a6'
      ctx.fillRect(-1.5, -6, 1.3, 12)
    }),
    arrowPlug: stamp(40, 16, (ctx) => {
      strain(ctx)
      ctx.fillStyle = '#ffffff'
      ctx.beginPath()
      ctx.moveTo(-7, 0)
      ctx.lineTo(1, -6.5)
      ctx.lineTo(12, -6.5)
      ctx.lineTo(13, -5.5)
      ctx.lineTo(13, 5.5)
      ctx.lineTo(12, 6.5)
      ctx.lineTo(1, 6.5)
      ctx.closePath()
      ctx.fill()
      ctx.fillStyle = '#a6a6a6'
      ctx.fillRect(3.4, -6.5, 1.3, 13)
    }),
    clip: stamp(16, 20, (ctx) => {
      ctx.fillStyle = '#ffffff'
      ctx.beginPath()
      ctx.roundRect(-4.5, -7.5, 9, 15, 2)
      ctx.fill()
      ctx.fillStyle = '#9a9a9a'
      ctx.fillRect(-4.5, -4.2, 9, 1)
      ctx.fillRect(-4.5, 3.2, 9, 1)
    }),
    tie: stamp(16, 16, (ctx) => {
      ctx.fillStyle = '#ffffff'
      ctx.beginPath()
      ctx.roundRect(-3.5, -8, 7, 16, 1.5)
      ctx.fill()
      // A darker edge, or it would blend into light cables.
      ctx.fillStyle = '#5a5a5a'
      ctx.fillRect(-3.5, -6.5, 1, 13)
      ctx.fillRect(2.5, -6.5, 1, 13)
    }),
  }
}
