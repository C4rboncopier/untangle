import { createStore } from 'zustand/vanilla'
import { createDoc, newId } from '../document/ops'
import type { DocumentStore } from '../document/store'
import type { Doc, Id } from '../document/types'
import type { View } from '../render/viewport'
import { readDoc, readFileText, writeFileText } from '../storage/file'
import { ConflictError, type Library, type Version } from '../storage/library'

/** How long editing must pause before saving, and the longest work goes unsaved, ms. */
const SAVE_DELAY = 500
const SAVE_LIMIT = 3000
const RETRY_DELAY = 5000
/** How much time an earlier version stands for, ms. */
const VERSION_EVERY = 10 * 60_000

interface Host {
  view(): View
  notify(text: string): void
  /** Called with the workspace to open next time. */
  remember(id: Id): void
}

/** Which workspace is open, and keeping it saved. */
export class Session {
  readonly state = createStore<{ saving: 'saved' | 'pending' | 'failed' }>(() => ({
    saving: 'saved',
  }))
  /** Revision last read or written. Null until the workspace is first saved. */
  private rev: number | null = null
  private dirty = false
  private dirtySince = 0
  private versionAt: number | null = null
  private editedAt: string
  private timer: ReturnType<typeof setTimeout> | undefined
  private writing: Promise<void> = Promise.resolve()

  constructor(
    private readonly store: DocumentStore,
    readonly library: Library,
    private readonly host: Host,
  ) {
    this.editedAt = store.doc.updatedAt
    store.subscribe(({ kind }) => {
      if (kind === 'load') return
      this.editedAt = new Date().toISOString()
      this.touch()
    })
  }

  /** Notes that the view moved. Worth keeping, but not worth creating a workspace for. */
  viewMoved(): void {
    if (this.rev !== null) this.touch()
  }

  private touch(): void {
    if (!this.dirty) this.dirtySince = Date.now()
    this.dirty = true
    if (this.state.getState().saving === 'saved') this.state.setState({ saving: 'pending' })
    const waited = Date.now() - this.dirtySince
    this.schedule(Math.max(0, Math.min(SAVE_DELAY, SAVE_LIMIT - waited)))
  }

  private schedule(delay: number): void {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.save(), delay)
  }

  /** Saves now if anything changed. Saves run one after another. */
  save(): Promise<void> {
    clearTimeout(this.timer)
    this.writing = this.writing.then(() => this.write())
    return this.writing
  }

  private async write(): Promise<void> {
    if (!this.dirty) return
    if (this.store.busy) {
      this.schedule(SAVE_DELAY)
      return
    }
    // Cables may still be sliding. Save the shape they have now.
    this.store.flush()
    clearTimeout(this.timer)
    this.dirty = false
    const now = Date.now()
    const keepOld = this.versionAt === null || now - this.versionAt >= VERSION_EVERY
    try {
      this.rev = await this.library.write(this.asSaved(), this.rev, keepOld)
      if (keepOld) this.versionAt = now
      this.host.remember(this.store.doc.id)
      if (!this.dirty) this.state.setState({ saving: 'saved' })
    } catch (error) {
      if (error instanceof ConflictError) this.splitOff()
      else this.failed(error)
    }
  }

  private asSaved(): Doc {
    return {
      ...this.store.doc,
      viewport: { ...this.host.view() },
      updatedAt: this.editedAt,
    }
  }

  private failed(error: unknown): void {
    this.dirty = true
    if (this.state.getState().saving !== 'failed') {
      console.error(error)
      this.host.notify('This browser could not save your work. Export a file to keep a copy of it.')
    }
    this.state.setState({ saving: 'failed' })
    this.schedule(RETRY_DELAY)
  }

  /** Another tab saved this workspace too. Goes on as a separate copy, so neither is lost. */
  private splitOff(): void {
    const name = copyName(this.store.doc.name)
    this.store.become(newId(), name)
    this.rev = null
    this.host.notify(
      `This workspace was also changed in another tab. This tab goes on as “${name}”.`,
    )
    this.touch()
    this.schedule(0)
  }

  // Changing workspace

  /** Shows a workspace, once the one being left is saved. */
  private async show(doc: Doc, rev: number | null): Promise<void> {
    if (this.store.busy) this.store.cancel()
    await this.save()
    clearTimeout(this.timer)
    this.dirty = false
    this.rev = rev
    this.versionAt = null
    this.state.setState({ saving: 'saved' })
    this.editedAt = doc.updatedAt
    this.store.load(doc)
    this.host.remember(doc.id)
  }

  async open(id: Id): Promise<boolean> {
    const found = await this.library.read(id)
    if (!found) {
      this.host.notify('That workspace could not be opened. It no longer exists.')
      return false
    }
    const result = readDoc(found.doc)
    if (!result.ok) {
      this.host.notify(`That workspace could not be opened. ${result.reason}`)
      return false
    }
    await this.show(result.doc, found.rev)
    return true
  }

  /** Opens a new workspace and saves it at once, so that it shows up in the list. */
  async create(doc: Doc = createDoc('Untitled')): Promise<void> {
    await this.show(doc, null)
    this.touch()
    await this.save()
  }

  async duplicate(id: Id): Promise<void> {
    if (id === this.store.doc.id) await this.save()
    const found = await this.library.read(id)
    const result = readDoc(found?.doc ?? this.store.doc)
    if (!result.ok) {
      this.host.notify(`That workspace could not be copied. ${result.reason}`)
      return
    }
    await this.create({ ...result.doc, id: newId(), name: copyName(result.doc.name) })
  }

  async remove(id: Id): Promise<void> {
    const open = id === this.store.doc.id
    if (open) this.dirty = false
    await this.writing
    await this.library.remove(id)
    if (!open) return
    const [next] = await this.library.list()
    if (!next || !(await this.open(next.id))) await this.show(createDoc('Untitled'), null)
  }

  async importText(text: string): Promise<boolean> {
    const result = readFileText(text)
    if (!result.ok) {
      this.host.notify(result.reason)
      return false
    }
    const { doc } = result
    const taken = doc.id === this.store.doc.id || (await this.library.read(doc.id))
    await this.create(taken ? { ...doc, id: newId() } : doc)
    return true
  }

  exportText(): string {
    if (!this.store.busy) this.store.flush()
    return writeFileText(this.asSaved())
  }

  // Earlier versions

  async versions(): Promise<{ at: string; doc: Doc }[]> {
    const all: Version[] = await this.library.versions(this.store.doc.id)
    return all.flatMap(({ at, doc }) => {
      const result = readDoc(doc)
      return result.ok ? [{ at, doc: result.doc }] : []
    })
  }

  /** Brings an earlier version back as an edit, so it can be undone. */
  restore({ doc }: { doc: Doc }): void {
    this.store.transact('Restore version', (d) => {
      const { nodes, connections, groups, bundles, cableOrder, settings, name } = doc
      Object.assign(d, { nodes, connections, groups, bundles, cableOrder, settings, name })
    })
  }
}

const copyName = (name: string) => (name.endsWith(' copy') ? name : `${name} copy`)
