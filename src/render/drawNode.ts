import { portPoint } from '../document/layout'
import type { Node, Port } from '../document/types'
import { iconPath } from '../presets/icons'
import { cableHex, isCableColor, type Palette } from './palette'

export const FONT = '"Archivo Variable", system-ui, sans-serif'
/** Room around the faceplate for the sockets that sit on its edge. */
export const NODE_MARGIN = 9
const CORNER = 4
const PAD = 14

/** Draws a node's faceplate: everything except cables, selection and hover. */
export function drawNode(
  ctx: CanvasRenderingContext2D,
  node: Node,
  palette: Palette,
  textScale: number,
): void {
  const { w, h } = node
  ctx.beginPath()
  ctx.roundRect(0, 0, w, h, CORNER)
  ctx.fillStyle = palette.face
  ctx.fill()
  ctx.beginPath()
  ctx.roundRect(0.5, 0.5, w - 1, h - 1, CORNER - 0.5)
  ctx.lineWidth = 1
  ctx.strokeStyle = palette.edge
  ctx.stroke()

  let x = PAD
  if (isCableColor(node.color)) {
    ctx.beginPath()
    ctx.roundRect(x - 4, 9, 22, 22, 3)
    ctx.fillStyle = cableHex(palette, node.color)
    ctx.fill()
    drawIcon(ctx, node.icon, x - 1, 12, 16, palette.face)
    x += 26
  } else {
    drawIcon(ctx, node.icon, x - 1, 12, 16, palette.icon)
    x += 23
  }
  const lock = node.locked ? 20 : 0
  if (lock) drawIcon(ctx, 'lock', w - PAD - 11, 14, 12, palette.muted)

  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.fillStyle = palette.text
  ctx.font = `600 semi-condensed ${13 * textScale}px ${FONT}`
  ctx.fillText(fitText(ctx, node.name, w - x - PAD + 4 - lock), x, 20.5)

  ctx.font = `450 semi-condensed ${11.5 * textScale}px ${FONT}`
  const sides = new Set(node.ports.map((p) => p.side))
  const half = sides.has('left') && sides.has('right') ? (w - PAD * 2 - 10) / 2 : w - PAD * 2
  for (const port of node.ports) {
    const at = portPoint({ ...node, x: 0, y: 0 }, port)
    drawSocket(ctx, port, at.x, at.y, palette)
    if (port.side === 'top' || port.side === 'bottom') continue
    ctx.fillStyle = palette.muted
    ctx.textAlign = port.side === 'left' ? 'left' : 'right'
    ctx.fillText(fitText(ctx, port.name, half), port.side === 'left' ? PAD : w - PAD, at.y + 0.5)
  }
}

/** Socket outline. Its shape shows the direction: round in, square out, diamond both. */
export function socketShape(dir: Port['dir'], x: number, y: number, r: number): Path2D {
  const path = new Path2D()
  if (dir === 'in') path.arc(x, y, r, 0, Math.PI * 2)
  else if (dir === 'out') path.roundRect(x - r * 0.9, y - r * 0.9, r * 1.8, r * 1.8, r * 0.3)
  else {
    const d = r * 1.2
    path.moveTo(x, y - d)
    path.lineTo(x + d, y)
    path.lineTo(x, y + d)
    path.lineTo(x - d, y)
    path.closePath()
  }
  return path
}

function drawSocket(
  ctx: CanvasRenderingContext2D,
  port: Port,
  x: number,
  y: number,
  palette: Palette,
): void {
  ctx.fillStyle = palette.socketRing
  ctx.fill(socketShape(port.dir, x, y, 7))
  ctx.fillStyle = palette.socketHole
  ctx.fill(socketShape(port.dir, x, y, 4))
}

function drawIcon(
  ctx: CanvasRenderingContext2D,
  name: string,
  x: number,
  y: number,
  size: number,
  color: string,
): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(size / 24, size / 24)
  ctx.lineWidth = 2
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = color
  ctx.stroke(iconPath(name))
  ctx.restore()
}

/** Shortens text to a width, ending in an ellipsis. */
export function fitText(ctx: CanvasRenderingContext2D, text: string, width: number): string {
  if (ctx.measureText(text).width <= width) return text
  let low = 0
  let high = text.length
  while (low < high) {
    const mid = Math.ceil((low + high) / 2)
    if (ctx.measureText(`${text.slice(0, mid).trimEnd()}…`).width <= width) low = mid
    else high = mid - 1
  }
  return low === 0 ? '' : `${text.slice(0, low).trimEnd()}…`
}
