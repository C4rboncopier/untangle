import { useEffect, useState } from 'react'
import { run } from '../app/commands'
import { renameGroup, updateNode } from '../document/ops'
import { useDoc, useUi, useView, useWorkspace } from './context'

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

export function Empty() {
  const ws = useWorkspace()
  const empty = useDoc((d) => Object.keys(d.nodes).length === 0)
  if (!empty) return null
  return (
    <div className="empty">
      <p>Double-click anywhere to add a node.</p>
      <div className="split">
        <button type="button" className="button framed" onClick={() => run(ws, 'library')}>
          Browse nodes
        </button>
      </div>
    </div>
  )
}
