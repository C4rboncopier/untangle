import { test as base, expect, type Page } from '@playwright/test'
import type { Workspace } from '../src/app/workspace'
import type { Doc } from '../src/document/types'

declare global {
  interface Window {
    untangle: Workspace
  }
}

export interface Spot {
  x: number
  y: number
}

/** Finds things on the canvas by name, since tests can't see inside it. */
export class Table {
  constructor(readonly page: Page) {}

  async open(): Promise<void> {
    await this.page.goto('/')
    await this.page.locator('.topbar').waitFor()
  }

  /** Starts from a set of plain nodes at the given places, and connections between them. */
  async load(
    nodes: Record<string, [number, number]>,
    wires: [string, string][] = [],
  ): Promise<void> {
    await this.page.evaluate(
      async ({ nodes, wires }) => {
        const from = (path: string) => import(/* @vite-ignore */ path)
        const ops = await from('/src/document/ops.ts')
        const { genericNode } = await from('/src/presets/nodes.ts')
        const doc = ops.createDoc('Test')
        const made: Record<string, ReturnType<typeof ops.createNode>> = {}
        for (const [name, [x, y]] of Object.entries(nodes)) {
          made[name] = ops.createNode({ ...genericNode, name }, { x, y })
          ops.addNode(doc, made[name])
        }
        for (const [a, b] of wires) {
          ops.connect(
            doc,
            { nodeId: made[a].id, portId: made[a].ports[1].id },
            { nodeId: made[b].id, portId: made[b].ports[0].id },
            'orange',
          )
        }
        window.untangle.store.load(doc)
      },
      { nodes, wires },
    )
    await this.rest()
  }

  doc(): Promise<Doc> {
    return this.page.evaluate(() => window.untangle.doc)
  }

  async node(name: string) {
    const doc = await this.doc()
    const found = Object.values(doc.nodes).find((n) => n.name === name)
    if (!found) throw new Error(`No node called ${name}`)
    return found
  }

  async wires(): Promise<string[]> {
    const doc = await this.doc()
    return Object.values(doc.connections)
      .map((c) => `${doc.nodes[c.from.nodeId].name} > ${doc.nodes[c.to.nodeId].name}`)
      .sort()
  }

  toScreen(p: Spot): Promise<Spot> {
    return this.page.evaluate((p) => {
      const at = window.untangle.view.toScreen(p)
      const box = window.untangle.scene.canvas.getBoundingClientRect()
      return { x: at.x + box.x, y: at.y + box.y }
    }, p)
  }

  /** The middle of a node's title. */
  async title(name: string): Promise<Spot> {
    const n = await this.node(name)
    return this.toScreen({ x: n.x + n.w / 2, y: n.y + 18 })
  }

  /** A port. `outside` moves away from the node, onto a plug. */
  async port(name: string, side: 'left' | 'right', outside = 0): Promise<Spot> {
    const n = await this.node(name)
    return this.toScreen({ x: side === 'left' ? n.x - outside : n.x + n.w + outside, y: n.y + 52 })
  }

  /** The middle of the nth cable. */
  async cable(index = 0): Promise<Spot> {
    const at = await this.page.evaluate((index) => {
      const { world, doc } = window.untangle
      const curve = world.curve(doc.cableOrder[index], 4)
      return curve[Math.floor(curve.length / 2)]
    }, index)
    return this.toScreen(at)
  }

  async drag(from: Spot, to: Spot, steps = 10): Promise<void> {
    await this.hold(from, to, steps)
    await this.page.mouse.up()
  }

  /** Like drag, without letting go. */
  async hold(from: Spot, to: Spot, steps = 10): Promise<void> {
    await this.page.mouse.move(from.x, from.y)
    await this.page.mouse.down()
    await this.page.mouse.move(to.x, to.y, { steps })
  }

  async doubleClick(at: Spot): Promise<void> {
    await this.page.mouse.dblclick(at.x, at.y)
  }

  async click(at: Spot, shift = false): Promise<void> {
    if (shift) await this.page.keyboard.down('Shift')
    await this.page.mouse.click(at.x, at.y)
    if (shift) await this.page.keyboard.up('Shift')
  }

  /** Waits until every cable has come to rest and its shape is saved. */
  async rest(): Promise<void> {
    await expect
      .poll(() =>
        this.page.evaluate(() => {
          const ws = window.untangle
          return ws.world.awakeCount === 0 && !ws.scene.gliding
        }),
      )
      .toBe(true)
    await this.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(null))))
  }
}

export const test = base.extend<{ table: Table }>({
  table: async ({ page }, use) => {
    const problems: string[] = []
    page.on('pageerror', (e) => problems.push(String(e)))
    page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
    const table = new Table(page)
    await table.open()
    await use(table)
    expect(problems).toEqual([])
  },
})

export { expect }
