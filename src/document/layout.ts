import type { Node, Point, Port } from './types'

/** Space above the first port row, holding the node's name. */
export const HEADER = 40
export const ROW = 24
export const DEFAULT_WIDTH = 168
export const MIN_WIDTH = 96

const DIRECTION = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  top: { x: 0, y: -1 },
  bottom: { x: 0, y: 1 },
} as const

type Shape = Pick<Node, 'x' | 'y' | 'w' | 'h' | 'ports'>

/** Where a cable meets a port, and which way it leaves. */
export function portPoint(node: Shape, port: Port): Point & { dir: Point } {
  const peers = node.ports.filter((p) => p.side === port.side)
  const i = peers.indexOf(port)
  const dir = DIRECTION[port.side]
  if (port.side === 'left' || port.side === 'right') {
    return {
      x: port.side === 'left' ? node.x : node.x + node.w,
      y: node.y + HEADER + ROW * (i + 0.5),
      dir,
    }
  }
  return {
    x: node.x + (node.w * (i + 1)) / (peers.length + 1),
    y: port.side === 'top' ? node.y : node.y + node.h,
    dir,
  }
}

/** Smallest size that fits a node's ports. */
export function sizeFor(node: Pick<Node, 'ports'>): { w: number; h: number } {
  const count = (side: Port['side']) => node.ports.filter((p) => p.side === side).length
  const rows = Math.max(count('left'), count('right'))
  const across = Math.max(count('top'), count('bottom'))
  return { w: Math.max(MIN_WIDTH, (across + 1) * ROW), h: HEADER + rows * ROW + (rows ? 8 : 4) }
}

export interface Bounds {
  x: number
  y: number
  w: number
  h: number
}

export function boundsOf(items: readonly Bounds[]): Bounds | null {
  if (items.length === 0) return null
  const x = Math.min(...items.map((i) => i.x))
  const y = Math.min(...items.map((i) => i.y))
  const right = Math.max(...items.map((i) => i.x + i.w))
  const bottom = Math.max(...items.map((i) => i.y + i.h))
  return { x, y, w: right - x, h: bottom - y }
}
