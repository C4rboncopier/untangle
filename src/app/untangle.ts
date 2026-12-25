import type { Id } from '../document/types'
import type { Measures } from '../layout/measure'
import type { Workspace } from './workspace'

const MOVE_TIME = 420

export interface Proposal {
  state: 'working' | 'ready'
  /** How many nodes it may move. */
  scope: number
  before: Measures | null
  after: Measures | null
}

/** Ends the proposal that is open. Set while there is one. */
let abandon: (() => void) | null = null

/**
 * Works out a tidier layout and shows it on the table as a proposal. Nothing is kept until it is
 * applied, and applying it is one step to undo.
 */
export async function proposeLayout(ws: Workspace): Promise<void> {
  if (ws.ui.getState().proposal) return
  const picked = ws.picked().nodes.map((n) => n.id)
  const only: Id[] | null = picked.length > 1 ? picked : null
  const scope = only?.length ?? Object.keys(ws.doc.nodes).length
  const view = { x: ws.view.x, y: ws.view.y, zoom: ws.view.zoom }
  let stop = () => {}
  let live = true
  abandon = () => {
    live = false
    stop()
  }
  ws.store.flush()
  ws.ui.setState({ proposal: { state: 'working', scope, before: null, after: null }, menu: null })

  try {
    const [{ applyArrangement, arrange }, { measure }, { startEngine }] = await Promise.all([
      import('../layout/arrange'),
      import('../layout/measure'),
      import('../layout/engine'),
    ])
    if (!live) return
    const engine = startEngine()
    stop = engine.stop
    const before = measure(ws.doc)
    const result = await arrange(ws.doc, only, engine.run)
    engine.stop()
    if (!live) return

    ws.store.begin('Untangle')
    ws.glideTo(MOVE_TIME, () => ws.store.preview((d) => applyArrangement(d, result)))
    if (!only) ws.fit()
    abandon = () => {
      ws.store.cancel()
      ws.flyTo(view)
    }
    const after = measure(ws.doc)
    ws.ui.setState({ proposal: { state: 'ready', scope, before, after } })
  } catch (error) {
    if (!live) return
    console.error(error)
    stop()
    abandon = null
    ws.ui.setState({ proposal: null })
    ws.notify('No layout could be worked out. Your workspace is unchanged.')
  }
}

export function applyProposal(ws: Workspace): void {
  if (ws.ui.getState().proposal?.state !== 'ready') return
  abandon = null
  ws.ui.setState({ proposal: null })
  ws.store.commit()
  ws.sound('place')
}

export function cancelProposal(ws: Workspace): void {
  if (!ws.ui.getState().proposal) return
  ws.ui.setState({ proposal: null })
  abandon?.()
  abandon = null
}

/** What a proposal would change, in words. */
export function describeProposal({ before, after }: Proposal): { text: string; better: boolean } {
  if (!before || !after) return { text: '', better: false }
  const cables = (n: number) => `${n} crossing${n === 1 ? '' : 's'}`
  const shorter = before.length > 0 ? Math.round((1 - after.length / before.length) * 100) : 0
  const length =
    shorter === 0
      ? 'the same length of cable'
      : `${Math.abs(shorter)}% ${shorter > 0 ? 'less' : 'more'} cable`
  const fewer = after.crossings < before.crossings
  const same = after.crossings === before.crossings
  const better = fewer || (same && shorter > 0)
  const crossings = same
    ? before.crossings === 0
      ? 'No crossings, as before'
      : `Still ${cables(after.crossings)}`
    : `${cables(before.crossings)} now, ${after.crossings} after`
  return { text: `${crossings}, ${length}.`, better }
}
