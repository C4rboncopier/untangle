import { useEffect, useRef, useState } from 'react'
import { run } from '../app/commands'
import { applyProposal, cancelProposal, describeProposal } from '../app/untangle'
import type { Workspace } from '../app/workspace'
import { renameGroup, updateNode } from '../document/ops'
import { useDoc, useUi, useView, useWorkspace } from './context'
import { ExampleButtons } from './Workspaces'

/** Text field laid over a node or group while it is being named. */
export function Rename() {
  const id = useUi((s) => s.renaming)
  return id ? <RenameField key={id} id={id} /> : null
}

function RenameField({ id }: { id: string }) {
  const ws = useWorkspace()
  const view = useView((v) => v)
  const node = useDoc((d) => d.nodes[id])
  const group = useDoc((d) => d.groups[id])
  const [name, setName] = useState(node?.name ?? group?.name ?? '')
  const box = node ?? ws.scene.groupBoxes().find((g) => g.id === id)
  if (!box) return null
  const finish = (keep: boolean) => {
    if (ws.ui.getState().renaming !== id) return
    ws.ui.setState({ renaming: null })
    const next = name.trim()
    if (keep && next && next !== (node ?? group).name) {
      if (node) ws.store.transact('Rename node', (d) => updateNode(d, id, { name: next }))
      else ws.store.transact('Rename group', (d) => renameGroup(d, id, next))
    }
    ws.scene.canvas.focus()
  }
  const { zoom } = view
  return (
    <input
      type="text"
      className="rename"
      aria-label={node ? 'Node name' : 'Group name'}
      maxLength={200}
      value={name}
      // biome-ignore lint/a11y/noAutofocus: it appears because the user asked to type here
      autoFocus
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setName(e.target.value)}
      onBlur={() => finish(true)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') finish(true)
        if (e.key === 'Escape') finish(false)
      }}
      style={{
        left: (box.x - view.x) * zoom + 6 * zoom,
        top: (box.y - view.y) * zoom + (node ? 6 : 3) * zoom,
        width: Math.max(120, (node ? box.w - 12 : 220) * zoom),
        height: 28 * zoom,
        fontSize: Math.max(11, 13 * zoom),
      }}
    />
  )
}

/** Short reason beside the pointer, such as why a plug doesn't fit. */
export function Hint() {
  const hint = useUi((s) => s.hint)
  if (!hint) return null
  return (
    <div className="hint" style={{ translate: `${hint.x + 16}px ${hint.y + 18}px` }}>
      {hint.text}
    </div>
  )
}

/** Tells the user something they need to know, then leaves. */
export function Notice() {
  const ws = useWorkspace()
  const notice = useUi((s) => s.notice)
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => ws.ui.setState({ notice: null }), 6000)
    return () => clearTimeout(timer)
  }, [notice, ws])
  return (
    <div role="status" className="notice-area">
      {notice && <div className="notice">{notice.text}</div>}
    </div>
  )
}

/** Shown while a layout is being worked out, and then while it waits for a decision. */
export function LayoutBar() {
  const ws = useWorkspace()
  const proposal = useUi((s) => s.proposal)
  const keep = useRef<HTMLButtonElement>(null)
  const ready = proposal?.state === 'ready'
  useEffect(() => {
    if (ready) keep.current?.focus({ preventScroll: true })
  }, [ready])
  if (!proposal) return null
  const { text, better } = describeProposal(proposal)
  const end = (act: (ws: Workspace) => void) => {
    act(ws)
    ws.scene.canvas.focus()
  }
  return (
    <section className="layout-bar" aria-label="Proposed layout">
      <p role="status">
        {ready ? (
          <>
            <strong>
              {better ? 'Here is a tidier layout.' : 'This is no better than before.'}
            </strong>{' '}
            {text}
          </>
        ) : (
          `Working out a layout for ${proposal.scope} nodes`
        )}
      </p>
      {ready && (
        <button
          type="button"
          ref={keep}
          className={better ? 'button primary' : 'button framed'}
          onClick={() => end(applyProposal)}
        >
          Keep it
        </button>
      )}
      <button type="button" className="button framed" onClick={() => end(cancelProposal)}>
        {ready ? 'Put it back' : 'Cancel'}
      </button>
    </section>
  )
}

export function Empty() {
  const ws = useWorkspace()
  const empty = useDoc((d) => Object.keys(d.nodes).length === 0)
  // With the library open, this is where the first node will be dropped.
  const choosing = useUi((s) => s.side === 'library')
  if (!empty || choosing) return null
  return (
    <div className="empty">
      <p>Double-click anywhere to add a node.</p>
      <div className="split">
        <button type="button" className="button framed" onClick={() => run(ws, 'library')}>
          Browse nodes
        </button>
      </div>
      <section aria-label="Examples">
        <p>Or take an example apart:</p>
        <ExampleButtons />
      </section>
    </div>
  )
}
