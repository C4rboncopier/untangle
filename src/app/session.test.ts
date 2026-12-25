import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { addNode, createDoc, createNode } from '../document/ops'
import { DocumentStore } from '../document/store'
import type { Doc } from '../document/types'
import { genericNode } from '../presets/nodes'
import { writeFileText } from '../storage/file'
import { type Library, MemoryLibrary } from '../storage/library'
import { Session } from './session'

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-01-01T10:00:00Z') })
})
afterEach(() => {
  vi.useRealTimers()
})

function setup(library: Library = new MemoryLibrary(), doc = createDoc('First')) {
  const store = new DocumentStore(doc)
  const notices: string[] = []
  const session = new Session(store, library, {
    view: () => ({ x: 5, y: 6, zoom: 2 }),
    notify: (text) => notices.push(text),
    remember: () => {},
  })
  const add = (name: string) =>
    store.transact('Add', (d) => addNode(d, createNode({ ...genericNode, name }, { x: 0, y: 0 })))
  return { store, library, session, notices, add }
}
const names = (doc: unknown) =>
  Object.values((doc as Doc | undefined)?.nodes ?? {}).map((n) => n.name)
/** Lets saves that have started finish. */
const settle = () => vi.advanceTimersByTimeAsync(0)

test('a change is saved half a second later, with the view', async () => {
  const { library, session, store, add } = setup()
  add('A')
  expect(session.state.getState().saving).toBe('pending')
  await vi.advanceTimersByTimeAsync(499)
  expect(await library.list()).toEqual([])
  await vi.advanceTimersByTimeAsync(1)
  const saved = await library.read(store.doc.id)
  expect(names(saved?.doc)).toEqual(['A'])
  expect(saved?.doc).toMatchObject({ viewport: { x: 5, y: 6, zoom: 2 } })
  expect(session.state.getState().saving).toBe('saved')
})

test('an untouched new workspace leaves nothing behind', async () => {
  const { library } = setup()
  await vi.advanceTimersByTimeAsync(5000)
  expect(await library.list()).toEqual([])
})

test('looking around is remembered, but does not count as an edit', async () => {
  const { library, session, store, add } = setup()
  session.viewMoved()
  await vi.advanceTimersByTimeAsync(600)
  expect(await library.list()).toEqual([])
  add('A')
  await vi.advanceTimersByTimeAsync(600)
  const before = (await library.read(store.doc.id))!
  session.viewMoved()
  await vi.advanceTimersByTimeAsync(600)
  const after = (await library.read(store.doc.id))!
  expect(after.rev).toBe(before.rev + 1)
  expect((after.doc as Doc).updatedAt).toBe((before.doc as Doc).updatedAt)
})

test('steady editing is still saved every few seconds', async () => {
  const { library, store, add } = setup()
  for (let i = 0; i < 20; i++) {
    add(`N${i}`)
    await vi.advanceTimersByTimeAsync(300)
  }
  expect(names((await library.read(store.doc.id))?.doc).length).toBeGreaterThan(8)
})

test('nothing is saved in the middle of a drag', async () => {
  const { library, store, add } = setup()
  add('A')
  await vi.advanceTimersByTimeAsync(600)
  const { rev } = (await library.read(store.doc.id))!
  store.begin('Move')
  store.preview((d) => {
    Object.values(d.nodes)[0].x = 99
  })
  await vi.advanceTimersByTimeAsync(5000)
  expect((await library.read(store.doc.id))?.rev).toBe(rev)
  store.commit()
  await vi.advanceTimersByTimeAsync(600)
  expect((await library.read(store.doc.id))?.rev).toBe(rev + 1)
})

test('a failed save says so once, keeps trying, and recovers', async () => {
  const library = new MemoryLibrary()
  const write = vi.spyOn(library, 'write').mockRejectedValue(new Error('full'))
  const { session, notices, add } = setup(library)
  add('A')
  await vi.advanceTimersByTimeAsync(600)
  expect(session.state.getState().saving).toBe('failed')
  await vi.advanceTimersByTimeAsync(20_000)
  expect(notices).toHaveLength(1)
  write.mockRestore()
  await vi.advanceTimersByTimeAsync(10_000)
  expect(session.state.getState().saving).toBe('saved')
  expect(await library.list()).toHaveLength(1)
})

test('two tabs editing one workspace both keep their work', async () => {
  const library = new MemoryLibrary()
  const one = setup(library)
  one.add('Shared')
  await vi.advanceTimersByTimeAsync(600)
  const two = setup(library)
  await two.session.open(one.store.doc.id)
  two.add('From two')
  await vi.advanceTimersByTimeAsync(600)
  one.add('From one')
  await vi.advanceTimersByTimeAsync(600)

  const all = await library.list()
  expect(all.map((s) => s.name).sort()).toEqual(['First', 'First copy'])
  const docs = await Promise.all(all.map(async (s) => names((await library.read(s.id))?.doc)))
  expect(docs.map((d) => d.join()).sort()).toEqual(['Shared,From one', 'Shared,From two'])
  expect(one.notices[0]).toMatch(/another tab/)

  // The copy goes on being saved as itself.
  one.add('Later')
  await vi.advanceTimersByTimeAsync(600)
  expect(await library.list()).toHaveLength(2)
})

test('switching workspaces saves the one being left first', async () => {
  const { library, session, store, add } = setup()
  add('A')
  const first = store.doc.id
  await session.create(createDoc('Second'))
  expect(store.doc.name).toBe('Second')
  expect(names((await library.read(first))?.doc)).toEqual(['A'])
  expect(await session.open(first)).toBe(true)
  expect(store.doc.name).toBe('First')
  expect(store.canUndo).toBe(false)
})

test('a damaged workspace is not opened, and the open one stays', async () => {
  const { library, session, store, notices } = setup()
  const broken = createDoc('Broken')
  broken.cableOrder = ['gone']
  await library.write(broken, null)
  expect(await session.open(broken.id)).toBe(false)
  expect(store.doc.name).toBe('First')
  expect(notices[0]).toMatch(/could not be opened/)
})

test('deleting the open workspace moves to another, and it does not come back', async () => {
  const { library, session, store, add } = setup()
  add('A')
  await vi.advanceTimersByTimeAsync(600)
  const first = store.doc.id
  await session.create(createDoc('Second'))
  add('B')
  await session.remove(store.doc.id)
  expect(store.doc.id).toBe(first)
  await vi.advanceTimersByTimeAsync(5000)
  expect((await library.list()).map((s) => s.name)).toEqual(['First'])
  await session.remove(first)
  expect(store.doc.name).toBe('Untitled')
  expect(names(store.doc)).toEqual([])
})

test('duplicating makes a separate workspace and opens it', async () => {
  const { library, session, store, add } = setup()
  add('A')
  const first = store.doc.id
  await session.duplicate(first)
  expect(store.doc.name).toBe('First copy')
  expect(store.doc.id).not.toBe(first)
  add('B')
  await vi.advanceTimersByTimeAsync(600)
  expect(names((await library.read(first))?.doc)).toEqual(['A'])
})

test('an imported file opens as its own workspace, never over an existing one', async () => {
  const { library, session, store, add } = setup()
  add('A')
  await vi.advanceTimersByTimeAsync(600)
  const text = writeFileText(store.doc)
  add('B')
  expect(await session.importText(text)).toBe(true)
  expect(names(store.doc)).toEqual(['A'])
  expect(await library.list()).toHaveLength(2)
})

test('a bad file is refused and the open workspace is untouched', async () => {
  const { session, store, notices } = setup()
  const before = store.doc
  expect(await session.importText('nonsense')).toBe(false)
  expect(store.doc).toBe(before)
  expect(notices).toEqual(['This is not an Untangle file.'])
})

test('earlier versions are kept as work goes on, ten at most, and can be brought back', async () => {
  const { session, store, add } = setup()
  add('Start')
  await vi.advanceTimersByTimeAsync(600)
  for (let i = 0; i < 14; i++) {
    add(`N${i}`)
    await vi.advanceTimersByTimeAsync(11 * 60_000)
  }
  const versions = await session.versions()
  expect(versions).toHaveLength(10)
  expect(versions[0].at > versions[9].at).toBe(true)
  const now = names(store.doc)
  session.restore(versions[9])
  expect(names(store.doc).length).toBeLessThan(now.length)
  store.undo()
  expect(names(store.doc)).toEqual(now)
  await settle()
})
