import { type DBSchema, type IDBPDatabase, openDB } from 'idb'
import type { Doc, Id } from '../document/types'
import { type Sketch, sketchOf } from './sketch'

/** Earlier versions kept for each workspace. */
export const VERSIONS_KEPT = 10

export interface Summary {
  id: Id
  name: string
  updatedAt: string
  nodes: number
  connections: number
  sketch: Sketch
}

export interface Version {
  at: string
  /** Not checked yet: it may come from an older release, or be damaged. */
  doc: unknown
}

/** Thrown when a workspace was saved by someone else, such as another tab, since it was read. */
export class ConflictError extends Error {}

/** Where workspaces are kept. */
export interface Library {
  /** False when nothing outlives the tab. */
  readonly lasting: boolean
  /** Newest first. */
  list(): Promise<Summary[]>
  read(id: Id): Promise<{ doc: unknown; rev: number } | null>
  /**
   * Saves a workspace and returns its new revision. `rev` is the revision last seen, or null for
   * a workspace never saved. `keepOld` puts what was there before among the earlier versions.
   */
  write(doc: Doc, rev: number | null, keepOld?: boolean): Promise<number>
  remove(id: Id): Promise<void>
  /** Newest first. */
  versions(id: Id): Promise<Version[]>
}

const summarize = (doc: Doc): Summary => ({
  id: doc.id,
  name: doc.name,
  updatedAt: doc.updatedAt,
  nodes: Object.keys(doc.nodes).length,
  connections: Object.keys(doc.connections).length,
  sketch: sketchOf(doc),
})
const newestFirst = (list: Summary[]) => list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))

/** Used when the browser blocks storage, and in tests. */
export class MemoryLibrary implements Library {
  readonly lasting = false
  private readonly docs = new Map<Id, { doc: Doc; rev: number }>()
  private readonly old = new Map<Id, Version[]>()

  async list(): Promise<Summary[]> {
    return newestFirst([...this.docs.values()].map((d) => summarize(d.doc)))
  }

  async read(id: Id) {
    return this.docs.get(id) ?? null
  }

  async write(doc: Doc, rev: number | null, keepOld = false): Promise<number> {
    const stored = this.docs.get(doc.id)
    if ((stored?.rev ?? null) !== rev) throw new ConflictError()
    if (stored && keepOld) {
      const list = [{ at: stored.doc.updatedAt, doc: stored.doc }, ...(this.old.get(doc.id) ?? [])]
      this.old.set(doc.id, list.slice(0, VERSIONS_KEPT))
    }
    const next = (rev ?? 0) + 1
    this.docs.set(doc.id, { doc, rev: next })
    return next
  }

  async remove(id: Id): Promise<void> {
    this.docs.delete(id)
    this.old.delete(id)
  }

  async versions(id: Id): Promise<Version[]> {
    return this.old.get(id) ?? []
  }
}

interface Tables extends DBSchema {
  docs: { key: Id; value: { id: Id; rev: number; doc: Doc } }
  summaries: { key: Id; value: Summary }
  versions: { key: [Id, string]; value: Version & { id: Id } }
}

class BrowserLibrary implements Library {
  readonly lasting = true
  constructor(private readonly db: IDBPDatabase<Tables>) {}

  async list(): Promise<Summary[]> {
    return newestFirst(await this.db.getAll('summaries'))
  }

  async read(id: Id) {
    return (await this.db.get('docs', id)) ?? null
  }

  async write(doc: Doc, rev: number | null, keepOld = false): Promise<number> {
    // One transaction, so a workspace and its summary can never disagree, and two tabs can
    // never both believe they saved last.
    const tx = this.db.transaction(['docs', 'summaries', 'versions'], 'readwrite')
    const docs = tx.objectStore('docs')
    const stored = await docs.get(doc.id)
    if ((stored?.rev ?? null) !== rev) {
      tx.abort()
      await tx.done.catch(() => {})
      throw new ConflictError()
    }
    const next = (rev ?? 0) + 1
    const versions = tx.objectStore('versions')
    const work: Promise<unknown>[] = [
      docs.put({ id: doc.id, rev: next, doc }),
      tx.objectStore('summaries').put(summarize(doc)),
    ]
    if (stored && keepOld) {
      work.push(versions.put({ id: doc.id, at: stored.doc.updatedAt, doc: stored.doc }))
      const keys = await versions.getAllKeys(forWorkspace(doc.id))
      for (const key of keys.slice(0, -VERSIONS_KEPT)) work.push(versions.delete(key))
    }
    await Promise.all([...work, tx.done])
    return next
  }

  async remove(id: Id): Promise<void> {
    const tx = this.db.transaction(['docs', 'summaries', 'versions'], 'readwrite')
    await Promise.all([
      tx.objectStore('docs').delete(id),
      tx.objectStore('summaries').delete(id),
      tx.objectStore('versions').delete(forWorkspace(id)),
      tx.done,
    ])
  }

  async versions(id: Id): Promise<Version[]> {
    return (await this.db.getAll('versions', forWorkspace(id))).reverse()
  }
}

const forWorkspace = (id: Id) => IDBKeyRange.bound([id, ''], [id, '\uffff'])

/** Opens the browser's storage, or falls back to memory where it is blocked. */
export async function openLibrary(): Promise<Library> {
  try {
    const db = await openDB<Tables>('untangle', 1, {
      upgrade(db) {
        db.createObjectStore('docs', { keyPath: 'id' })
        db.createObjectStore('summaries', { keyPath: 'id' })
        db.createObjectStore('versions', { keyPath: ['id', 'at'] })
      },
    })
    return new BrowserLibrary(db)
  } catch (error) {
    console.warn('Browser storage is not available, so work is kept in memory only.', error)
    return new MemoryLibrary()
  }
}
