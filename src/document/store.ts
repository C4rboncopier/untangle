import { freeze, produce } from 'immer'
import type { Doc, Id, Point } from './types'

export type ChangeKind = 'edit' | 'preview' | 'cancel' | 'undo' | 'redo' | 'load' | 'settle'

export interface Change {
  kind: ChangeKind
  doc: Doc
  before: Doc
}

interface Entry {
  label: string
  before: Doc
  after: Doc
}

const HISTORY_LIMIT = 200

/**
 * Holds the document and its history. Documents are immutable, so history is a list of
 * references: undo is exact, and unchanged parts are shared rather than copied.
 */
export class DocumentStore {
  /** Asks for the shapes of cables still moving. Called before an edit opens and before undo. */
  flush: () => void = () => {}
  private current: Doc
  private past: Entry[] = []
  private future: Entry[] = []
  private gesture: { label: string; before: Doc } | null = null
  private readonly listeners = new Set<(change: Change) => void>()

  constructor(doc: Doc) {
    this.current = freeze(doc, true)
  }

  get doc(): Doc {
    return this.current
  }
  /** Whether a drag or other gesture is open. Its changes may still be cancelled. */
  get busy(): boolean {
    return this.gesture !== null
  }
  get canUndo(): boolean {
    return this.past.length > 0
  }
  get canRedo(): boolean {
    return this.future.length > 0
  }
  get undoLabel(): string | null {
    return this.past.at(-1)?.label ?? null
  }
  get redoLabel(): string | null {
    return this.future.at(-1)?.label ?? null
  }

  subscribe(listener: (change: Change) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** Makes one edit and one history entry. An edit that changes nothing leaves neither. */
  transact<T>(label: string, edit: (draft: Doc) => T): T {
    if (this.gesture) this.commit()
    this.flush()
    let result!: T
    const before = this.current
    const after = produce(before, (draft) => {
      result = edit(draft)
    })
    if (after !== before) {
      this.record(label, before, after)
      this.set(after, 'edit')
    }
    return result
  }

  /** Starts a continuous edit such as a drag. */
  begin(label: string): void {
    if (this.gesture) this.commit()
    this.flush()
    this.gesture = { label, before: this.current }
  }

  /** Changes the document during a gesture, without adding history. */
  preview(edit: (draft: Doc) => void): void {
    if (!this.gesture) throw new Error('preview() needs begin() first')
    const after = produce(this.current, (draft) => {
      edit(draft)
    })
    if (after !== this.current) this.set(after, 'preview')
  }

  /** Ends a gesture as a single history entry. */
  commit(): void {
    const gesture = this.gesture
    this.gesture = null
    if (!gesture || gesture.before === this.current) return
    this.record(gesture.label, gesture.before, this.current)
    this.emit('edit', gesture.before)
  }

  /** Ends a gesture as if it never happened. */
  cancel(): void {
    const gesture = this.gesture
    this.gesture = null
    if (gesture && gesture.before !== this.current) this.set(gesture.before, 'cancel')
  }

  /**
   * Saves the shape cables came to rest in. The only change the simulation may make. It joins
   * the newest history entry, so undoing that edit also undoes the movement it caused.
   */
  settlePaths(paths: Iterable<readonly [Id, Point[]]>): void {
    const after = produce(this.current, (draft) => {
      for (const [id, path] of paths) {
        const c = draft.connections[id]
        if (c) c.cable.path = path
      }
    })
    if (after === this.current) return
    const top = this.past.at(-1)
    if (top && !this.gesture) top.after = after
    this.set(after, 'settle')
  }

  undo(): void {
    this.step(this.past, this.future, 'undo')
  }

  redo(): void {
    this.step(this.future, this.past, 'redo')
  }

  /** Replaces everything and forgets history. */
  load(doc: Doc): void {
    this.gesture = null
    this.past = []
    this.future = []
    this.set(freeze(doc, true), 'load')
  }

  /** Goes on under another id and name, through history too, without counting as an edit. */
  become(id: Id, name: string): void {
    const renamed = (doc: Doc): Doc => freeze({ ...doc, id, name })
    for (const entry of [...this.past, ...this.future]) {
      entry.before = renamed(entry.before)
      entry.after = renamed(entry.after)
    }
    this.set(renamed(this.current), 'settle')
  }

  private step(from: Entry[], to: Entry[], kind: 'undo' | 'redo'): void {
    if (this.gesture) this.cancel()
    if (from.length === 0) return
    this.flush()
    const entry = from.pop()!
    to.push(entry)
    this.set(kind === 'undo' ? entry.before : entry.after, kind)
  }

  private record(label: string, before: Doc, after: Doc): void {
    this.past.push({ label, before, after })
    if (this.past.length > HISTORY_LIMIT) this.past.shift()
    this.future = []
  }

  private set(doc: Doc, kind: ChangeKind): void {
    const before = this.current
    this.current = doc
    this.emit(kind, before)
  }

  private emit(kind: ChangeKind, before: Doc): void {
    for (const listener of this.listeners) listener({ kind, doc: this.current, before })
  }
}
