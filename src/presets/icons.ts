import type { LucideIcon } from 'lucide-react'
import * as appWindow from 'lucide-react/icons/app-window'
import * as blocks from 'lucide-react/icons/blocks'
import * as box from 'lucide-react/icons/box'
import * as circuitBoard from 'lucide-react/icons/circuit-board'
import * as cloud from 'lucide-react/icons/cloud'
import * as cpu from 'lucide-react/icons/cpu'
import * as creditCard from 'lucide-react/icons/credit-card'
import * as database from 'lucide-react/icons/database'
import * as diamond from 'lucide-react/icons/diamond'
import * as fileText from 'lucide-react/icons/file-text'
import * as flag from 'lucide-react/icons/flag'
import * as globe from 'lucide-react/icons/globe'
import * as hardDrive from 'lucide-react/icons/hard-drive'
import * as keyRound from 'lucide-react/icons/key-round'
import * as lightbulb from 'lucide-react/icons/lightbulb'
import * as listOrdered from 'lucide-react/icons/list-ordered'
import * as lock from 'lucide-react/icons/lock'
import * as mail from 'lucide-react/icons/mail'
import * as monitor from 'lucide-react/icons/monitor'
import * as network from 'lucide-react/icons/network'
import * as pack from 'lucide-react/icons/package'
import * as router from 'lucide-react/icons/router'
import * as server from 'lucide-react/icons/server'
import * as shield from 'lucide-react/icons/shield'
import * as smartphone from 'lucide-react/icons/smartphone'
import * as speaker from 'lucide-react/icons/speaker'
import * as split from 'lucide-react/icons/split'
import * as squareCheck from 'lucide-react/icons/square-check'
import * as user from 'lucide-react/icons/user'
import * as webhook from 'lucide-react/icons/webhook'
import * as wifi from 'lucide-react/icons/wifi'

type Shape = [tag: string, attributes: Record<string, string>]

/** Icons a node can carry. Drawn by React in panels and as paths on the canvas. */
const modules = {
  box,
  monitor,
  smartphone,
  server,
  router,
  network,
  wifi,
  shield,
  database,
  'hard-drive': hardDrive,
  cloud,
  globe,
  'app-window': appWindow,
  webhook,
  blocks,
  package: pack,
  'list-ordered': listOrdered,
  'key-round': keyRound,
  'credit-card': creditCard,
  mail,
  cpu,
  'circuit-board': circuitBoard,
  speaker,
  'square-check': squareCheck,
  split,
  diamond,
  flag,
  lightbulb,
  'file-text': fileText,
  user,
  lock,
}

export const iconNames = Object.keys(modules).filter((name) => name !== 'lock')

const find = (name: string) => modules[name as keyof typeof modules] ?? box

export const iconComponent = (name: string): LucideIcon => find(name).default

/** The package exports its shapes but leaves them out of its types. */
const shapesOf = (name: string): Shape[] =>
  (find(name) as unknown as { __iconData: { node: Shape[] } }).__iconData.node

const paths = new Map<string, Path2D>()

/** An icon as a path in a 24 by 24 box. */
export function iconPath(name: string): Path2D {
  const cached = paths.get(name)
  if (cached) return cached
  const path = new Path2D()
  for (const [tag, a] of shapesOf(name)) {
    const n = (key: string) => Number(a[key] ?? 0)
    if (tag === 'path') path.addPath(new Path2D(a.d))
    else if (tag === 'rect') {
      path.roundRect(n('x'), n('y'), n('width'), n('height'), n('rx') || n('ry'))
    } else if (tag === 'circle') {
      path.moveTo(n('cx') + n('r'), n('cy'))
      path.arc(n('cx'), n('cy'), n('r'), 0, Math.PI * 2)
    } else if (tag === 'ellipse') {
      path.moveTo(n('cx') + n('rx'), n('cy'))
      path.ellipse(n('cx'), n('cy'), n('rx'), n('ry'), 0, 0, Math.PI * 2)
    } else if (tag === 'line') {
      path.moveTo(n('x1'), n('y1'))
      path.lineTo(n('x2'), n('y2'))
    } else if (tag === 'polyline' || tag === 'polygon') {
      path.addPath(new Path2D(`M${a.points}${tag === 'polygon' ? 'Z' : ''}`))
    }
  }
  paths.set(name, path)
  return path
}
