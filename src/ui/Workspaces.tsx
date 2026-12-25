import { Copy, FileUp, Plus, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useStore } from 'zustand'
import { pickFile } from '../app/files'
import type { Workspace } from '../app/workspace'
import type { Doc } from '../document/types'
import { buildExample, examples } from '../presets/examples'
import type { Summary } from '../storage/library'
import { type Sketch, sketchOf } from '../storage/sketch'
import { useDoc, useWorkspace } from './context'
import { IconButton } from './controls'
import { counted } from './counted'

/** Where things stand, in one line: what is in it and whether it is safe. */
export function Status({ id }: { id: string }) {
  const ws = useWorkspace()
  const nodes = useDoc((d) => Object.keys(d.nodes).length)
  const cables = useDoc((d) => Object.keys(d.connections).length)
  const saving = useStore(ws.session.state, (s) => s.saving)
  return (
    <p className="quiet status" id={id}>
      {counted(nodes, 'node')}, {counted(cables, 'connection')}
      <br />
      {saving === 'failed'
        ? 'Not saved. Export a file to keep a copy.'
        : !ws.session.library.lasting
          ? 'This browser blocks storage. Export a file to keep your work.'
          : saving === 'pending'
            ? 'Saving'
            : 'Saved in this browser'}
    </p>
  )
}

/** Every workspace on this device. */
export function Workspaces({ close }: { close: () => void }) {
  const ws = useWorkspace()
  const [list, setList] = useState<Summary[] | null>(null)
  const [leaving, setLeaving] = useState<string | null>(null)
  const refresh = useCallback(async () => {
    await ws.session.save()
    setList(await ws.session.library.list())
  }, [ws])
  useEffect(() => {
    refresh()
  }, [refresh])
  const open = useDoc((d) => d.id)

  return (
    <div className="panel-body">
      <div className="split">
        <button
          type="button"
          className="button framed"
          onClick={() => {
            close()
            ws.session.create()
          }}
        >
          <Plus size={16} strokeWidth={1.75} aria-hidden />
          New workspace
        </button>
        <button
          type="button"
          className="button framed"
          onClick={() => {
            close()
            pickFile(ws)
          }}
        >
          <FileUp size={16} strokeWidth={1.75} aria-hidden />
          Open a file
        </button>
      </div>
      {list?.length === 0 && (
        <p className="quiet">
          Nothing saved yet. A workspace is kept as soon as you add something.
        </p>
      )}
      <ul className="workspaces" aria-label="Saved in this browser">
        {list?.map((s) => (
          <li key={s.id} aria-current={s.id === open || undefined}>
            <button
              type="button"
              className="workspace"
              onClick={() => {
                close()
                if (s.id !== open) openThen(ws, s.id)
              }}
            >
              <Thumbnail sketch={s.sketch} />
              <span className="workspace-text">
                <span>{s.name || 'Untitled'}</span>
                <span className="quiet">
                  {counted(s.nodes, 'node')}, {counted(s.connections, 'connection')}
                </span>
                <span className="quiet">
                  {s.id === open ? 'Open now' : `Changed ${ago(s.updatedAt)}`}
                </span>
              </span>
            </button>
            {leaving === s.id ? (
              <div className="confirm">
                <span>Delete for good?</span>
                <button
                  type="button"
                  className="button primary"
                  onClick={async () => {
                    setLeaving(null)
                    await ws.session.remove(s.id)
                    refresh()
                  }}
                >
                  Delete
                </button>
                <button
                  type="button"
                  className="button"
                  // biome-ignore lint/a11y/noAutofocus: the button that opened this just went away
                  autoFocus
                  onClick={() => setLeaving(null)}
                >
                  Keep
                </button>
              </div>
            ) : (
              <div className="cluster">
                <IconButton
                  icon={Copy}
                  label={`Duplicate ${s.name}`}
                  onClick={async () => {
                    close()
                    await ws.session.duplicate(s.id)
                  }}
                />
                <IconButton
                  icon={Trash2}
                  label={`Delete ${s.name}`}
                  onClick={() => setLeaving(s.id)}
                />
              </div>
            )}
          </li>
        ))}
      </ul>
      <section>
        <h3>Examples</h3>
        <ExampleButtons onOpen={close} />
      </section>
      {unsafeStorage() && (
        <p className="quiet">
          Safari can clear saved workspaces after seven days without a visit. Export a file to keep
          a copy.
        </p>
      )}
    </div>
  )
}

/** Each opens as a new workspace, so an example can be changed freely. */
export function ExampleButtons({ onOpen }: { onOpen?: () => void }) {
  const ws = useWorkspace()
  const sketches = useMemo(() => examples.map((e) => sketchOf(buildExample(e))), [])
  return (
    <ul className="workspaces" aria-label="Examples">
      {examples.map((e, i) => (
        <li key={e.name}>
          <button
            type="button"
            className="workspace"
            onClick={async () => {
              onOpen?.()
              await ws.session.create(buildExample(e))
              ws.fit()
            }}
          >
            <Thumbnail sketch={sketches[i]} />
            <span className="workspace-text">
              <span>{e.name}</span>
              <span className="quiet">{e.about}</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}

const openThen = (ws: Workspace, id: string) => ws.session.open(id)

/** Safari is the one browser that clears storage on a timer. */
function unsafeStorage(): boolean {
  const { userAgent } = navigator
  return /Safari/.test(userAgent) && !/Chrome|Chromium|Edg|Android/.test(userAgent)
}

function Thumbnail({ sketch }: { sketch: Sketch }) {
  const { box } = sketch
  const pad = Math.max(box.w, box.h) * 0.06 + 20
  // Lines stay readable however large the workspace is.
  const line = Math.max(box.w / 96, box.h / 60) * 1.6
  return (
    <svg
      className="thumbnail"
      width="96"
      height="60"
      viewBox={`${box.x - pad} ${box.y - pad} ${box.w + pad * 2} ${box.h + pad * 2}`}
      aria-hidden="true"
    >
      {sketch.cables.map(([color, points], i) => (
        <polyline
          // biome-ignore lint/suspicious/noArrayIndexKey: a still picture, never reordered
          key={i}
          data-color={color}
          points={points.join(' ')}
          strokeWidth={line}
        />
      ))}
      {sketch.nodes.map(([x, y, w, h], i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a still picture, never reordered
        <rect key={i} x={x} y={y} width={w} height={h} rx={line * 1.5} />
      ))}
    </svg>
  )
}

/** Earlier states of the open workspace. */
export function Versions({ close }: { close: () => void }) {
  const ws = useWorkspace()
  const [list, setList] = useState<{ at: string; doc: Doc }[] | null>(null)
  useEffect(() => {
    ws.session.versions().then(setList)
  }, [ws])
  return (
    <div className="panel-body">
      <p className="quiet">
        A version is kept every ten minutes while you work, up to ten. Bringing one back can be
        undone.
      </p>
      {list?.length === 0 && <p>There are no earlier versions of this workspace yet.</p>}
      <ul>
        {list?.map((v) => (
          <li key={v.at}>
            <button
              type="button"
              className="row-button"
              onClick={() => {
                close()
                ws.session.restore(v)
                ws.fit()
              }}
            >
              <span>
                {new Date(v.at).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' })}
              </span>
              <span className="quiet">
                {counted(Object.keys(v.doc.nodes).length, 'node')},{' '}
                {counted(Object.keys(v.doc.connections).length, 'connection')}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

function ago(iso: string): string {
  const seconds = (Date.parse(iso) - Date.now()) / 1000
  const format = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
  if (seconds > -60) return 'just now'
  if (seconds > -3600) return format.format(Math.round(seconds / 60), 'minute')
  if (seconds > -86_400) return format.format(Math.round(seconds / 3600), 'hour')
  if (seconds > -86_400 * 30) return format.format(Math.round(seconds / 86_400), 'day')
  return format.format(Math.round(seconds / (86_400 * 30)), 'month')
}
