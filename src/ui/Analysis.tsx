import { useMemo } from 'react'
import { analyze } from '../document/analysis'
import { boundsOf } from '../document/layout'
import type { Doc, Id } from '../document/types'
import { measure } from '../layout/measure'
import { useDoc, useWorkspace } from './context'
import { counted } from './counted'

const list = new Intl.ListFormat('en')
const MOST_SHOWN = 6

/** Plain facts about the workspace. No score: a complicated diagram is not a bad one. */
export function Analysis({ close }: { close: () => void }) {
  const ws = useWorkspace()
  const doc = useDoc((d) => d)
  const { alone, loops, busiest } = useMemo(() => analyze(doc), [doc])
  const { crossings } = useMemo(() => measure(doc), [doc])
  const nodes = Object.keys(doc.nodes).length
  const show = (ids: Id[]) => {
    close()
    ws.select(ids)
    const box = boundsOf(ids.map((id) => ws.doc.nodes[id]))
    if (box) ws.reveal(box)
  }

  return (
    <div className="panel-body">
      <p>
        {counted(nodes, 'node')}, {counted(Object.keys(doc.connections).length, 'connection')},{' '}
        {counted(crossings, 'crossing')}.
      </p>
      <Finding
        title="Not connected"
        none="Every node has a cable."
        rows={
          alone.length > 0
            ? [{ key: 'alone', label: named(doc, alone), count: alone.length, ids: alone }]
            : []
        }
        show={show}
      />
      <Finding
        title="Loops"
        none="No node leads back to itself."
        rows={loops.map((ids) => ({
          key: ids[0],
          label: named(doc, ids),
          count: ids.length,
          ids,
        }))}
        show={show}
      />
      <Finding
        title="Most connected"
        none="Nothing is connected yet."
        rows={busiest.slice(0, MOST_SHOWN).map(({ id, count }) => ({
          key: id,
          label: named(doc, [id]),
          count,
          ids: [id],
        }))}
        show={show}
      />
    </div>
  )
}

interface Row {
  key: string
  label: string
  count: number
  ids: Id[]
}

function Finding(props: { title: string; none: string; rows: Row[]; show: (ids: Id[]) => void }) {
  const { title, none, rows, show } = props
  return (
    <section>
      <h3>{title}</h3>
      {rows.length === 0 ? (
        <p className="quiet">{none}</p>
      ) : (
        <ul>
          {rows.slice(0, 20).map((r) => (
            <li key={r.key}>
              <button type="button" className="row-button" onClick={() => show(r.ids)}>
                <span className="clipped">{r.label}</span>
                <span className="quiet">{r.count}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function named(doc: Doc, ids: readonly Id[]): string {
  const names = ids.slice(0, MOST_SHOWN).map((id) => doc.nodes[id].name || 'Unnamed')
  const more = ids.length - names.length
  return list.format(more > 0 ? [...names, `${more} more`] : names)
}
