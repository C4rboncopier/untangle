import { X } from 'lucide-react'
import { useEffect, useMemo, useRef } from 'react'
import type { Connection, Doc, End, Id } from '../document/types'
import { useDoc, useUi, useWorkspace } from './context'
import { IconButton } from './controls'

/**
 * The diagram as text: every node and what it is connected to. The canvas means nothing to a screen
 * reader, so this is how the diagram is read without seeing it.
 */
export function Outline() {
  const ws = useWorkspace()
  const open = useUi((s) => s.side === 'outline')
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (open) heading.current?.focus()
  }, [open])
  if (!open) return null
  const close = () => {
    ws.ui.setState({ side: null })
    ws.scene.canvas.focus()
  }
  return (
    <aside className="panel side" aria-label="Outline">
      <div className="panel-head">
        <h2 ref={heading} tabIndex={-1}>
          Outline
        </h2>
        <IconButton icon={X} label="Close" onClick={close} />
      </div>
      <OutlineList />
    </aside>
  )
}

function OutlineList() {
  const ws = useWorkspace()
  const doc = useDoc((d) => d)
  const selected = useUi((s) => s.selected)
  const cables = useMemo(() => byNode(doc), [doc])
  // Cables mostly run from left to right, so column by column puts what comes first at the top.
  const nodes = useMemo(
    () =>
      Object.values(doc.nodes).sort(
        (a, b) => Math.round(a.x / 120) - Math.round(b.x / 120) || a.y - b.y,
      ),
    [doc.nodes],
  )
  if (nodes.length === 0) return <p className="panel-body quiet">There are no nodes yet.</p>
  return (
    <div className="panel-body">
      <ul aria-label="Nodes">
        {nodes.map((n) => (
          <li key={n.id} className="outline-node">
            <button
              type="button"
              className="row-button"
              aria-pressed={selected.has(n.id)}
              onClick={() => {
                ws.select([n.id])
                ws.reveal(n)
              }}
            >
              {n.name || 'Unnamed'}
            </button>
            <ul>
              {cables.get(n.id)?.map((c) => (
                <li key={c.id}>{describe(doc, c, n.id)}</li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </div>
  )
}

function byNode(doc: Doc): Map<Id, Connection[]> {
  const out = new Map<Id, Connection[]>()
  const add = (id: Id, c: Connection) => {
    const list = out.get(id)
    if (list) list.push(c)
    else out.set(id, [c])
  }
  for (const id of doc.cableOrder) {
    const c = doc.connections[id]
    add(c.from.nodeId, c)
    if (c.to.nodeId !== c.from.nodeId) add(c.to.nodeId, c)
  }
  return out
}

/** Such as "Requests to Gateway, Auth (Token)", seen from one of the two nodes. */
function describe(doc: Doc, c: Connection, from: Id): string {
  const outward = c.from.nodeId === from
  const [here, there] = outward ? [c.from, c.to] : [c.to, c.from]
  const port = (e: End) => doc.nodes[e.nodeId].ports.find((p) => p.id === e.portId)?.name
  const word = c.directed ? (outward ? 'to' : 'from') : 'with'
  const other = doc.nodes[there.nodeId].name || 'Unnamed'
  const text = [`${port(here) || 'Port'} ${word} ${other}`, port(there)].filter(Boolean).join(', ')
  return c.label ? `${text} (${c.label})` : text
}
