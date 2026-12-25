import {
  CanvasSource,
  Color,
  Container,
  Graphics,
  Mesh,
  type MeshGeometry,
  type Renderer,
  type Shader,
  Sprite,
  Texture,
  Ticker,
  TilingSprite,
  WebGLRenderer,
} from 'pixi.js'
import type { Cable } from '../cables/cable'
import { curveAt, resample } from '../cables/geometry'
import type { CableWorld } from '../cables/world'
import { LANE } from '../document/holds'
import { type Bounds, boundsOf } from '../document/layout'
import type { Bundle, Connection, Doc, Id, Node, Point } from '../document/types'
import type { Guide } from '../interaction/snap'
import { CableMaterial, CableMesh } from './cableMesh'
import { drawNode, FONT, fitText, NODE_MARGIN } from './drawNode'
import { Drawn } from './drawn'
import { createHardware, type Hardware, PLUG_ANCHOR } from './hardware'
import { cableHex, type Palette, paletteFor } from './palette'
import type { Viewport } from './viewport'

/** Space between a group's members and its edge, and room for its label. */
const GROUP_PAD = 22
const GROUP_HEAD = 34
/** How long the zoom must hold still before text is redrawn at the new size, ms. */
const REDRAW_DELAY = 120
const REDRAW_BUDGET = 5
/** Empty space around an exported image, world px. */
const PICTURE_EDGE = 40
const DIM_TIME = 0.14
const DIMMED = 0.2

export type PortMark = Point & { state: 'open' | 'target' | 'hover'; dir: 'in' | 'out' | 'both' }

/** Everything drawn that is not part of the document. */
export interface Marks {
  selected: ReadonlySet<Id>
  hovered: Id | null
  /** Ids kept bright while everything else dims. */
  lit: ReadonlySet<Id> | null
  marquee: Bounds | null
  guides: readonly Guide[]
  ports: readonly PortMark[]
  /** Cable held above the nodes. */
  raised: Id | null
}

export const noMarks = (): Marks => ({
  selected: new Set(),
  hovered: null,
  lit: null,
  marquee: null,
  guides: [],
  ports: [],
  raised: null,
})

interface NodeView {
  node: Node
  face: Drawn
}
interface GroupView {
  plate: Graphics
  label: Drawn
  bounds: Bounds
  name: string
  labelWidth: number
}
interface CableView {
  connection: Connection
  mesh: CableMesh
  outline: Mesh<MeshGeometry, Shader> | null
  plugs: [Sprite, Sprite]
  clips: Map<Id, Sprite>
  label: Drawn | null
  labelText: string
  version: number
  /** Straight pieces per particle in the mesh, finer when zoomed in. */
  steps: number
  box: { left: number; top: number; right: number; bottom: number }
}
/** Something deleted, fading out before it goes. */
interface Leaving {
  parts: Container[]
  left: number
}
interface Glide {
  time: number
  length: number
  nodes: Map<Id, Point>
  cables: Map<Id, { x: Float64Array; y: Float64Array }>
  ties: Map<Id, Point>
}

export interface GroupBox extends Bounds {
  id: Id
  labelWidth: number
}

/** Draws the document. Holds no truth of its own: everything here can be rebuilt from it. */
export class Scene {
  readonly canvas: HTMLCanvasElement
  marks: Marks = noMarks()
  textScale = 1
  palette: Palette = paletteFor('dark', false)
  private readonly stage = new Container()
  private readonly grid: TilingSprite
  private readonly table = new Container({ isRenderGroup: true })
  private readonly groupLayer = new Container()
  private readonly cableLayer = new Container()
  private readonly fastenerLayer = new Container()
  private readonly nodeLayer = new Container()
  private readonly plugLayer = new Container()
  private readonly labelLayer = new Container()
  private readonly raisedLayer = new Container()
  private readonly overlay = new Graphics()
  private readonly material = new CableMaterial()
  private readonly hardware: Hardware = createHardware()
  private readonly nodes = new Map<Id, NodeView>()
  private readonly groups = new Map<Id, GroupView>()
  private readonly cables = new Map<Id, CableView>()
  private readonly ties = new Map<Id, { sprite: Sprite; bundle: Bundle }>()
  private order: readonly Id[] = []
  private doc: Doc | null = null
  private glide: Glide | null = null
  private leaving: Leaving[] = []
  /** How long deleted things take to fade, s. Zero removes them at once. */
  fadeTime = 0.12
  private dim = 0
  private raised: Id | null = null
  private zoom = 0
  private zoomedAt = 0
  /** Set while an image is being made: texture px per world px. */
  private pictureScale: number | null = null

  private constructor(
    private readonly renderer: Renderer,
    private readonly world: CableWorld,
    private readonly view: Viewport,
  ) {
    this.canvas = renderer.canvas as HTMLCanvasElement
    this.grid = new TilingSprite({ texture: Texture.EMPTY, width: 1, height: 1 })
    this.table.addChild(
      this.groupLayer,
      this.cableLayer,
      this.fastenerLayer,
      this.nodeLayer,
      this.plugLayer,
      this.labelLayer,
      this.raisedLayer,
    )
    this.stage.addChild(this.grid, this.table, this.overlay)
    this.stage.eventMode = 'none'
  }

  static async create(world: CableWorld, view: Viewport): Promise<Scene> {
    // Pixi's own clock would wake up on every frame, forever. `render` moves it on instead.
    Ticker.system.autoStart = false
    const renderer = new WebGLRenderer()
    await renderer.init({
      antialias: true,
      autoDensity: true,
      resolution: window.devicePixelRatio,
      width: view.width,
      height: view.height,
      background: paletteFor('dark', false).canvas,
    })
    // Text is painted once per picture, so the font has to be there first.
    await Promise.allSettled([
      document.fonts.load(`600 13px ${FONT}`),
      document.fonts.load(`450 11px ${FONT}`),
    ])
    return new Scene(renderer as Renderer, world, view)
  }

  resize(): void {
    this.renderer.resize(this.view.width, this.view.height, window.devicePixelRatio)
  }

  setLook(palette: Palette, textScale: number): void {
    this.palette = palette
    this.textScale = textScale
    this.renderer.background.color = palette.canvas
    this.material.background = new Color(palette.canvas).toNumber()
    this.material.depth = palette.cableDepth
    this.grid.texture = gridTexture(palette.gridDot)
    for (const v of this.nodes.values()) this.paintNode(v)
    for (const v of this.cables.values()) {
      this.tintCable(v)
      v.labelText = ''
    }
    for (const v of this.groups.values()) v.name = ''
    for (const v of this.ties.values()) v.sprite.tint = palette.tie
    const { doc } = this
    // Forgetting it makes every part redraw, including those that only change with the document.
    this.doc = null
    if (doc) this.sync(doc)
  }

  /** Remembers where everything is drawn now, so the next change is shown as movement. */
  startGlide(ms: number): void {
    if (ms <= 0) {
      this.glide = null
      return
    }
    const nodes = new Map<Id, Point>()
    for (const [id, v] of this.nodes) nodes.set(id, { x: v.face.x, y: v.face.y })
    const ties = new Map<Id, Point>()
    for (const [id, v] of this.ties) ties.set(id, { x: v.sprite.x, y: v.sprite.y })
    const cables = new Map<Id, { x: Float64Array; y: Float64Array }>()
    for (const id of this.cables.keys()) {
      const c = this.world.get(id)
      if (c) cables.set(id, this.pose(id, c, this.glideAmount()))
    }
    this.glide = { time: 0, length: ms / 1000, nodes, cables, ties }
  }

  get gliding(): boolean {
    return this.glide !== null
  }

  private glideAmount(): number {
    if (!this.glide) return 1
    return 1 - (1 - Math.min(1, this.glide.time / this.glide.length)) ** 3
  }

  /** Matches what exists on screen to the document. */
  sync(doc: Doc): void {
    const before = this.doc
    this.doc = doc
    this.grid.visible = doc.settings.grid !== null

    for (const [id, v] of this.nodes) {
      if (doc.nodes[id]) continue
      this.fade([v.face])
      this.nodes.delete(id)
    }
    for (const node of Object.values(doc.nodes)) {
      let v = this.nodes.get(node.id)
      if (!v) {
        v = { node, face: new Drawn() }
        this.nodes.set(node.id, v)
        this.nodeLayer.addChild(v.face)
        this.paintNode(v)
      } else if (v.node !== node) {
        const same = looksSame(v.node, node)
        v.node = node
        if (!same) this.paintNode(v)
      }
      v.face.position.set(node.x, node.y)
    }

    for (const [id, v] of this.cables) {
      if (doc.connections[id] || (id === this.marks.raised && this.world.get(id))) continue
      this.dropCable(v)
      this.cables.delete(id)
    }
    for (const c of Object.values(doc.connections)) {
      // A cable that only moved is noticed when drawing. Redoing all of them on every step of a
      // drag would cost far more than the drag itself.
      if (!before || this.cables.get(c.id)?.connection !== c) this.syncCable(c)
    }
    if (doc.cableOrder !== this.order) this.sortCables(doc.cableOrder)
    if (!before || before.bundles !== doc.bundles) this.syncTies(doc)
    if (!before || before.groups !== doc.groups || before.nodes !== doc.nodes) this.syncGroups(doc)
  }

  /** Shows a cable that is not in the document yet, while it is being drawn from a port. */
  showDraft(connection: Connection): void {
    this.syncCable(connection)
  }

  hideDraft(id: Id): void {
    const v = this.cables.get(id)
    if (!v || this.doc?.connections[id]) return
    this.dropCable(v)
    this.cables.delete(id)
  }

  groupBoxes(): GroupBox[] {
    return [...this.groups].map(([id, g]) => ({ id, labelWidth: g.labelWidth, ...g.bounds }))
  }

  private paintNode(v: NodeView): void {
    const { node, face } = v
    face.paint(node.w, node.h, NODE_MARGIN, this.wantedScale(), (ctx) =>
      drawNode(ctx, node, this.palette, this.textScale),
    )
  }

  /** Paints everything into one image, without selection or grid. Null if it can't be made. */
  picture(): Promise<Blob | null> {
    const boxes: Bounds[] = [
      ...[...this.nodes.values()].map((v) => v.node),
      ...[...this.groups.values()].map((v) => v.bounds),
      ...[...this.cables.values()].map(({ box: b }) => ({
        x: b.left,
        y: b.top,
        w: b.right - b.left,
        h: b.bottom - b.top,
      })),
    ]
    const all = boundsOf(boxes)
    if (!all) return Promise.resolve(null)
    const { view, marks, dim } = this
    const { x, y, zoom, width, height } = view
    const gridShown = this.grid.visible
    const w = Math.ceil(all.w + PICTURE_EDGE * 2)
    const h = Math.ceil(all.h + PICTURE_EDGE * 2)
    // Graphics cards refuse very large images, so big workspaces get fewer px per unit.
    this.pictureScale = Math.min(2, 8000 / Math.max(w, h))
    this.glide = null
    this.marks = noMarks()
    this.dim = 0
    this.grid.visible = false
    view.resize(w, h)
    view.set({ x: all.x - PICTURE_EDGE, y: all.y - PICTURE_EDGE, zoom: 1 })
    this.renderer.resize(w, h, this.pictureScale)
    for (const v of this.nodes.values()) this.paintNode(v)
    for (const v of this.cables.values()) this.paintLabel(v)
    for (const v of this.groups.values()) this.paintGroupLabel(v)
    this.render(0)
    // The canvas is copied at this call, so the screen can be put back before it is shown.
    const image = new Promise<Blob | null>((done) => this.canvas.toBlob(done, 'image/png'))

    this.pictureScale = null
    this.marks = marks
    this.dim = dim
    this.grid.visible = gridShown
    view.resize(width, height)
    view.set({ x, y, zoom })
    this.resize()
    this.zoomedAt = 0
    this.render(0)
    return image
  }

  private wantedScale(): number {
    if (this.pictureScale) return this.pictureScale
    // Exactly the size on screen, so every pixel of the picture lands on one pixel.
    return this.view.zoom * window.devicePixelRatio
  }

  private syncCable(c: Connection): void {
    const cable = this.world.get(c.id)
    if (!cable) return
    let v = this.cables.get(c.id)
    if (!v) {
      const plug = () => {
        const s = new Sprite(this.hardware.plug)
        s.anchor.set(PLUG_ANCHOR, 0.5)
        return s
      }
      v = {
        connection: c,
        mesh: new CableMesh(this.material, cable),
        outline: null,
        plugs: [plug(), plug()],
        clips: new Map(),
        label: null,
        labelText: '',
        version: -1,
        steps: 4,
        box: { left: 0, top: 0, right: 0, bottom: 0 },
      }
      this.cables.set(c.id, v)
      this.cableLayer.addChild(v.mesh)
      this.plugLayer.addChild(...v.plugs)
    }
    const old = v.connection
    v.connection = c
    v.plugs[1].texture = c.directed ? this.hardware.arrowPlug : this.hardware.plug
    this.tintCable(v)

    for (const clip of c.cable.clips) {
      let s = v.clips.get(clip.id)
      if (!s) {
        s = new Sprite(this.hardware.clip)
        s.anchor.set(0.5)
        v.clips.set(clip.id, s)
        this.fastenerLayer.addChild(s)
      }
      s.tint = clip.locked ? this.palette.muted : this.palette.icon
      s.scale.set(clip.locked ? 1.12 : 1)
    }
    if (old.cable.clips !== c.cable.clips) {
      const kept = new Set(c.cable.clips.map((k) => k.id))
      for (const [id, s] of v.clips) {
        if (kept.has(id)) continue
        s.destroy()
        v.clips.delete(id)
      }
    }
    if (v.labelText !== c.label) this.paintLabel(v)
    v.version = -1
  }

  private tintCable(v: CableView): void {
    const color = cableHex(this.palette, v.connection.color)
    v.mesh.tint = color
    for (const p of v.plugs) p.tint = color
  }

  private paintLabel(v: CableView): void {
    v.labelText = v.connection.label
    if (!v.labelText) {
      v.label?.destroy()
      v.label = null
      return
    }
    if (!v.label) {
      v.label = new Drawn()
      this.labelLayer.addChild(v.label)
    }
    const { palette } = this
    const font = `500 semi-condensed ${11 * this.textScale}px ${FONT}`
    const measure = document.createElement('canvas').getContext('2d')!
    measure.font = font
    const text = fitText(measure, v.labelText, 180)
    const w = Math.ceil(measure.measureText(text).width) + 12
    const h = Math.round(17 * this.textScale)
    v.label.paint(w, h, 2, this.wantedScale(), (ctx) => {
      ctx.fillStyle = palette.canvas
      ctx.beginPath()
      ctx.roundRect(-2, -2, w + 4, h + 4, 4)
      ctx.fill()
      ctx.fillStyle = palette.face
      ctx.beginPath()
      ctx.roundRect(0, 0, w, h, 2.5)
      ctx.fill()
      ctx.font = font
      ctx.fillStyle = palette.text
      ctx.textBaseline = 'middle'
      ctx.fillText(text, 6, h / 2 + 0.5)
    })
    v.label.pivot.set(2 + w / 2, 2 + h / 2)
  }

  private dropCable(v: CableView): void {
    v.outline?.destroy()
    this.fade([v.mesh, ...v.plugs, ...v.clips.values(), ...(v.label ? [v.label] : [])])
  }

  private fade(parts: Container[]): void {
    this.leaving.push({ parts, left: this.fadeTime })
  }

  private fadeOut(dt: number): void {
    for (const l of this.leaving) {
      l.left -= dt
      for (const p of l.parts) {
        if (l.left <= 0) p.destroy()
        else p.alpha = Math.min(p.alpha, l.left / this.fadeTime)
      }
    }
    this.leaving = this.leaving.filter((l) => l.left > 0)
  }

  private sortCables(order: readonly Id[]): void {
    this.order = order
    const views = order.map((id) => this.cables.get(id)).filter((v) => v !== undefined)
    const free = views.filter((v) => v.connection.id !== this.raised)
    if (free.length === 0) return
    this.cableLayer.addChild(...free.flatMap((v) => (v.outline ? [v.outline, v.mesh] : [v.mesh])))
    this.plugLayer.addChild(...free.flatMap((v) => v.plugs))
  }

  private syncTies(doc: Doc): void {
    const seen = new Set<Id>()
    for (const bundle of Object.values(doc.bundles)) {
      for (const tie of bundle.ties) {
        seen.add(tie.id)
        let v = this.ties.get(tie.id)
        if (!v) {
          const sprite = new Sprite(this.hardware.tie)
          sprite.anchor.set(0.5)
          sprite.tint = this.palette.tie
          this.fastenerLayer.addChild(sprite)
          v = { sprite, bundle }
          this.ties.set(tie.id, v)
        }
        v.bundle = bundle
        v.sprite.position.set(tie.x, tie.y)
        v.sprite.rotation = tie.angle
        v.sprite.height = bundle.members.length * LANE + 5
      }
    }
    for (const [id, v] of this.ties) {
      if (seen.has(id)) continue
      v.sprite.destroy()
      this.ties.delete(id)
    }
  }

  private syncGroups(doc: Doc): void {
    const members = new Map<Id, Node[]>()
    for (const n of Object.values(doc.nodes)) {
      if (!n.groupId) continue
      const list = members.get(n.groupId)
      if (list) list.push(n)
      else members.set(n.groupId, [n])
    }
    for (const [id, v] of this.groups) {
      if (doc.groups[id] && members.has(id)) continue
      v.plate.destroy()
      v.label.destroy()
      this.groups.delete(id)
    }
    for (const g of Object.values(doc.groups)) {
      const inner = boundsOf(members.get(g.id) ?? [])
      if (!inner) continue
      let v = this.groups.get(g.id)
      if (!v) {
        v = { plate: new Graphics(), label: new Drawn(), bounds: inner, name: '', labelWidth: 0 }
        this.groups.set(g.id, v)
        this.groupLayer.addChild(v.plate, v.label)
      }
      const b = {
        x: inner.x - GROUP_PAD,
        y: inner.y - GROUP_HEAD,
        w: inner.w + GROUP_PAD * 2,
        h: inner.h + GROUP_HEAD + GROUP_PAD,
      }
      v.bounds = b
      v.plate.clear()
      v.plate
        .roundRect(b.x, b.y, b.w, b.h, 6)
        .fill(this.palette.group)
        .stroke({ width: 1, color: this.palette.groupEdge, alignment: 1 })
      const name = g.name || 'Group'
      if (v.name !== name) {
        v.name = name
        this.paintGroupLabel(v)
      }
      v.label.position.set(b.x + 14, b.y + 8)
    }
  }

  private paintGroupLabel(v: GroupView): void {
    const font = `550 semi-condensed ${12.5 * this.textScale}px ${FONT}`
    const measure = document.createElement('canvas').getContext('2d')!
    measure.font = font
    const text = fitText(measure, v.name, 280)
    const w = Math.ceil(measure.measureText(text).width)
    v.labelWidth = w
    v.label.paint(w, 18, 2, this.wantedScale(), (ctx) => {
      ctx.font = font
      ctx.fillStyle = this.palette.muted
      ctx.textBaseline = 'middle'
      ctx.fillText(text, 0, 9.5)
    })
  }

  /** Draws one frame. Returns true while something here still needs more frames. */
  render(dt: number): boolean {
    const { view, marks } = this
    this.table.scale.set(view.zoom)
    this.table.position.set(-view.x * view.zoom, -view.y * view.zoom)
    if (this.grid.visible) this.placeGrid()

    if (this.glide) {
      this.glide.time += dt
      if (this.glide.time >= this.glide.length) this.glide = null
      for (const v of this.cables.values()) v.version = -1
      this.placeGliding()
    }
    this.fadeOut(dt)
    const wanted = marks.lit ? 1 : 0
    const step = dt / DIM_TIME
    this.dim = wanted > this.dim ? Math.min(1, this.dim + step) : Math.max(0, this.dim - step)
    if (marks.raised !== this.raised) this.raise(marks.raised)

    const seen = {
      left: view.x - 20,
      top: view.y - 20,
      right: view.x + view.width / view.zoom + 20,
      bottom: view.y + view.height / view.zoom + 20,
    }
    const faded = 1 - (1 - DIMMED) * this.dim
    const lit = (id: Id) => (this.dim === 0 || marks.lit?.has(id) ? 1 : faded)
    for (const [id, v] of this.nodes) {
      const { face, node } = v
      face.visible =
        face.x < seen.right &&
        face.x + node.w > seen.left &&
        face.y < seen.bottom &&
        face.y + node.h > seen.top
      face.alpha = lit(id)
    }
    const amount = this.glideAmount()
    // Close up, a bend made of few straight pieces shows its corners.
    const steps = view.zoom > 2 ? 16 : view.zoom > 1.2 ? 8 : 4
    for (const [id, v] of this.cables) {
      const cable = this.world.get(id)
      if (!cable) continue
      // Off screen, only the box matters, and it doesn't depend on the detail.
      if (v.version !== cable.version || (v.steps !== steps && v.mesh.visible)) {
        this.shapeCable(v, cable, amount, steps)
      }
      const { box } = v
      const visible =
        box.left < seen.right &&
        box.right > seen.left &&
        box.top < seen.bottom &&
        box.bottom > seen.top
      const alpha = lit(id)
      v.mesh.visible = visible
      v.mesh.alpha = alpha
      for (const p of v.plugs) {
        p.visible = visible
        p.alpha = alpha
      }
      for (const s of v.clips.values()) s.alpha = alpha
      if (v.label) {
        v.label.visible = visible && view.zoom > 0.35
        v.label.alpha = alpha
      }
      this.outlineCable(v, marks.selected.has(id) ? 1 : marks.hovered === id ? 0.5 : 0)
    }
    for (const v of this.ties.values()) {
      v.sprite.alpha = v.bundle.members.some((m) => lit(m) === 1) ? 1 : faded
    }

    const waiting = this.sharpen()
    this.drawOverlay()
    this.renderer.render(this.stage)
    // Pixi frees graphics memory that has gone unused.
    Ticker.system.update()
    return this.glide !== null || this.dim !== wanted || waiting || this.leaving.length > 0
  }

  /** Redraws text at the size it is shown, a few pictures per frame, once zooming pauses. */
  private sharpen(): boolean {
    const now = performance.now()
    if (this.view.zoom !== this.zoom) {
      this.zoom = this.view.zoom
      this.zoomedAt = now
    }
    const wanted = this.wantedScale()
    const stale = (d: Drawn) => d.drawnScale !== wanted && d.visible
    const nodes = [...this.nodes.values()].filter((v) => stale(v.face))
    const labels = [...this.cables.values()].filter((v) => v.label && stale(v.label))
    const groups = [...this.groups.values()].filter((v) => stale(v.label))
    if (nodes.length + labels.length + groups.length === 0) return false
    if (now - this.zoomedAt < REDRAW_DELAY) return true
    for (const v of groups) this.paintGroupLabel(v)
    for (const v of labels) this.paintLabel(v)
    for (const v of nodes) {
      if (performance.now() - now > REDRAW_BUDGET) return true
      this.paintNode(v)
    }
    return true
  }

  private placeGliding(): void {
    const k = this.glideAmount()
    const between = (from: Point | undefined, to: Point) =>
      from ? { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k } : to
    for (const [id, v] of this.nodes) {
      const p = between(this.glide?.nodes.get(id), v.node)
      v.face.position.set(p.x, p.y)
    }
    for (const [id, v] of this.ties) {
      const tie = v.bundle.ties.find((t) => t.id === id)
      if (!tie) continue
      const p = between(this.glide?.ties.get(id), tie)
      v.sprite.position.set(p.x, p.y)
    }
  }

  /** A cable's particles as shown, part way through a glide if there is one. */
  private pose(id: Id, cable: Cable, k: number): { x: Float64Array; y: Float64Array } {
    const x = cable.x.slice(0, cable.n)
    const y = cable.y.slice(0, cable.n)
    const from = this.glide?.cables.get(id)
    if (!from || k >= 1) return { x, y }
    const old = resample(
      Array.from(from.x, (v, i) => ({ x: v, y: from.y[i] })),
      cable.n,
    )
    for (let i = 0; i < cable.n; i++) {
      x[i] = old[i].x + (x[i] - old[i].x) * k
      y[i] = old[i].y + (y[i] - old[i].y) * k
    }
    return { x, y }
  }

  private shapeCable(v: CableView, cable: Cable, k: number, steps: number): void {
    v.version = cable.version
    v.steps = steps
    const { n } = cable
    const { x, y } = k < 1 ? this.pose(cable.id, cable, k) : cable
    v.mesh.shape(x, y, n, steps)
    const { box } = v
    box.left = box.top = Number.POSITIVE_INFINITY
    box.right = box.bottom = Number.NEGATIVE_INFINITY
    for (let i = 0; i < n; i++) {
      box.left = Math.min(box.left, x[i])
      box.right = Math.max(box.right, x[i])
      box.top = Math.min(box.top, y[i])
      box.bottom = Math.max(box.bottom, y[i])
    }
    const ends = [
      [0, 1],
      [n - 1, n - 2],
    ]
    v.plugs.forEach((p, e) => {
      const [i, j] = ends[e]
      p.position.set(x[i], y[i])
      p.rotation = Math.atan2(y[j] - y[i], x[j] - x[i])
    })
    for (const h of cable.holds) {
      const s = v.clips.get(h.id)
      if (!s) continue
      const a = Math.max(0, h.index - 1)
      const b = Math.min(n - 1, h.index + 1)
      s.position.set(x[h.index], y[h.index])
      s.rotation = Math.atan2(y[b] - y[a], x[b] - x[a])
    }
    if (v.label) {
      const middle = (n - 1) / 2
      const i = Math.floor(middle)
      const p = curveAt(x, y, n, i, middle - i, { x: 0, y: 0 })
      v.label.position.set(p.x, p.y)
    }
  }

  private outlineCable(v: CableView, strength: number): void {
    if (strength === 0) {
      if (v.outline) v.outline.visible = false
      return
    }
    if (!v.outline) {
      v.outline = new Mesh<MeshGeometry, Shader>({
        geometry: v.mesh.geometry,
        shader: this.material.outline,
      })
      v.mesh.parent?.addChildAt(v.outline, v.mesh.parent.getChildIndex(v.mesh))
    }
    v.outline.visible = v.mesh.visible
    v.outline.tint = this.palette.select
    v.outline.alpha = strength
  }

  private raise(id: Id | null): void {
    const move = (v: CableView, cables: Container, plugs: Container) => {
      if (v.outline) cables.addChild(v.outline)
      cables.addChild(v.mesh)
      plugs.addChild(...v.plugs)
    }
    const old = this.raised && this.cables.get(this.raised)
    const next = id && this.cables.get(id)
    this.raised = id
    if (old) {
      move(old, this.cableLayer, this.plugLayer)
      this.sortCables(this.order)
    }
    if (next) move(next, this.raisedLayer, this.raisedLayer)
  }

  private placeGrid(): void {
    const { grid, view } = this
    const size = this.doc?.settings.grid ?? 20
    // Keep dots at a comfortable spacing on screen by skipping lines when zoomed out.
    let spacing = size * view.zoom
    while (spacing < 14) spacing *= 2
    grid.width = view.width
    grid.height = view.height
    grid.tileScale.set(spacing / GRID_TILE)
    grid.tilePosition.set(
      -((view.x * view.zoom) % spacing) - spacing / 2,
      -((view.y * view.zoom) % spacing) - spacing / 2,
    )
  }

  /** Selection, port highlights and guides, in screen px so lines keep their width. */
  private drawOverlay(): void {
    const { overlay: g, view, marks, palette } = this
    const z = view.zoom
    const sx = (x: number) => (x - view.x) * z
    const sy = (y: number) => (y - view.y) * z
    g.clear()
    const frame = (x: number, y: number, w: number, h: number, gap: number, corner: number) =>
      g.roundRect(sx(x) - gap, sy(y) - gap, w * z + gap * 2, h * z + gap * 2, corner * z + gap)

    for (const [id, v] of this.nodes) {
      const selected = marks.selected.has(id)
      if (!v.face.visible || (!selected && marks.hovered !== id)) continue
      const { x, y } = v.face
      frame(x, y, v.node.w, v.node.h, 3, 4)
      g.stroke({ width: selected ? 2 : 1, color: palette.select, alpha: selected ? 1 : 0.55 })
    }
    for (const [id, v] of this.groups) {
      const selected = marks.selected.has(id)
      if (!selected && marks.hovered !== id) continue
      frame(v.bounds.x, v.bounds.y, v.bounds.w, v.bounds.h, 2, 6)
      g.stroke({ width: selected ? 2 : 1, color: palette.select, alpha: selected ? 1 : 0.4 })
    }
    for (const [id, v] of this.ties) {
      if (!marks.selected.has(id) && marks.hovered !== id) continue
      const s = v.sprite
      const w = 7 * z
      const h = (s.height + 4) * z
      const cos = Math.cos(s.rotation)
      const sin = Math.sin(s.rotation)
      const corner = (u: number, t: number) => ({
        x: sx(s.x) + cos * u - sin * t,
        y: sy(s.y) + sin * u + cos * t,
      })
      g.poly([corner(-w, -h / 2), corner(w, -h / 2), corner(w, h / 2), corner(-w, h / 2)])
      g.stroke({ width: marks.selected.has(id) ? 2 : 1, color: palette.select })
    }
    for (const v of this.cables.values()) {
      for (const [id, s] of v.clips) {
        if (!marks.selected.has(id) && marks.hovered !== id) continue
        g.circle(sx(s.x), sy(s.y), 11 * z)
        g.stroke({ width: marks.selected.has(id) ? 2 : 1, color: palette.select })
      }
    }
    for (const p of marks.ports) {
      const r = (p.state === 'target' ? 12 : p.state === 'open' ? 9.5 : 10) * z
      markPort(g, p.dir, sx(p.x), sy(p.y), r)
      g.stroke({ width: p.state === 'target' ? 2.5 : 1.5, color: palette.good })
    }
    for (const line of marks.guides) {
      if (line.axis === 'x') g.moveTo(sx(line.at), sy(line.from)).lineTo(sx(line.at), sy(line.to))
      else g.moveTo(sx(line.from), sy(line.at)).lineTo(sx(line.to), sy(line.at))
      g.stroke({ width: 1, color: palette.guide })
    }
    if (marks.marquee) {
      const m = marks.marquee
      g.rect(sx(m.x), sy(m.y), m.w * z, m.h * z)
        .fill({ color: palette.select, alpha: 0.06 })
        .stroke({ width: 1, color: palette.select, alpha: 0.7 })
    }
  }

  destroy(): void {
    this.stage.destroy({ children: true })
    this.renderer.destroy()
  }
}

function markPort(g: Graphics, dir: PortMark['dir'], x: number, y: number, r: number): void {
  if (dir === 'in') g.circle(x, y, r)
  else if (dir === 'out') g.roundRect(x - r * 0.92, y - r * 0.92, r * 1.84, r * 1.84, r * 0.3)
  else {
    const d = r * 1.25
    g.poly([x, y - d, x + d, y, x, y + d, x - d, y])
  }
}

const looksSame = (a: Node, b: Node): boolean =>
  a.name === b.name &&
  a.w === b.w &&
  a.h === b.h &&
  a.color === b.color &&
  a.icon === b.icon &&
  a.locked === b.locked &&
  a.ports === b.ports

const GRID_TILE = 32

function gridTexture(color: string): Texture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = GRID_TILE * 2
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(GRID_TILE, GRID_TILE, 2.4, 0, Math.PI * 2)
  ctx.fill()
  return new Texture({ source: new CanvasSource({ resource: canvas, resolution: 2 }) })
}
