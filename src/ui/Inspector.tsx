import { Popover } from '@base-ui/react/popover'
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalSpaceAround,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalSpaceAround,
  ArrowLeftRight,
  ArrowRight,
  Cable,
  ChevronRight,
  Lock,
  LockOpen,
  type LucideIcon,
  Plus,
  Trash2,
  X,
} from 'lucide-react'
import { useState } from 'react'
import { canRun, command, run } from '../app/commands'
import {
  addPort,
  bundleOf,
  leaveGroup,
  membersOf,
  removePort,
  renameGroup,
  reverseConnection,
  setClipLocked,
  updateConnection,
  updateNode,
  updatePort,
} from '../document/ops'
import { findPort } from '../document/rules'
import { type Picked, pick } from '../document/select'
import type { Bundle, Clip, Connection, Group, Node, Port, PortDir, Side } from '../document/types'
import { iconComponent, iconNames } from '../presets/icons'
import { useDoc, useUi, useWorkspace } from './context'
import { Choice, ColorChoice, Field, IconButton, Keys, TextField, Toggle } from './controls'

const directions = [
  { value: 'in', label: 'Input' },
  { value: 'out', label: 'Output' },
  { value: 'both', label: 'Either way' },
] as const
const sides = [
  { value: 'left', label: 'Left' },
  { value: 'right', label: 'Right' },
  { value: 'top', label: 'Top' },
  { value: 'bottom', label: 'Bottom' },
] as const

/** Details of whatever is selected. Hidden when nothing is. */
export function Inspector() {
  const doc = useDoc((d) => d)
  const selected = useUi((s) => s.selected)
  const proposal = useUi((s) => s.proposal)
  if (selected.size === 0 || proposal) return null
  const found = pick(doc, selected)
  const { nodes, connections, groups, clips, ties } = found
  const count = nodes.length + connections.length + groups.length + clips.length + ties.length
  if (count === 0) return null
  return (
    <aside className="panel inspector" aria-label="Details">
      {count > 1 ? (
        <Several found={found} />
      ) : nodes[0] ? (
        <NodeDetails key={nodes[0].id} node={nodes[0]} />
      ) : connections[0] ? (
        <ConnectionDetails key={connections[0].id} connection={connections[0]} />
      ) : groups[0] ? (
        <GroupDetails key={groups[0].id} group={groups[0]} />
      ) : clips[0] ? (
        <ClipDetails key={clips[0].clip.id} {...clips[0]} />
      ) : (
        <TieDetails key={ties[0].tie.id} {...ties[0]} />
      )}
    </aside>
  )
}

function Head({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="panel-head">
      <h2>{title}</h2>
      {children}
    </div>
  )
}

/** A full-width action, with its shortcut. */
function Action({ id, icon: Icon, label }: { id: string; icon?: LucideIcon; label?: string }) {
  const ws = useWorkspace()
  const c = command(id)
  return (
    <button
      type="button"
      className="row-button"
      disabled={!canRun(ws, c)}
      onClick={() => run(ws, id)}
    >
      {Icon && <Icon size={16} strokeWidth={1.75} aria-hidden />}
      <span>{label ?? c.label}</span>
      {c.keys?.[0] && <Keys chord={c.keys[0]} />}
    </button>
  )
}

function NodeDetails({ node }: { node: Node }) {
  const ws = useWorkspace()
  const set = (fields: Parameters<typeof updateNode>[2], label = 'Edit node') =>
    ws.store.transact(label, (d) => updateNode(d, node.id, fields))
  return (
    <>
      <Head title="Node">
        <IconButton
          icon={node.locked ? Lock : LockOpen}
          label={node.locked ? 'Unlock position' : 'Lock position'}
          shortcut="lock"
          active={node.locked}
          onClick={() => run(ws, 'lock')}
        />
        <IconButton
          icon={Trash2}
          label="Delete node"
          shortcut="delete"
          onClick={() => run(ws, 'delete')}
        />
      </Head>
      <div className="panel-body">
        <div className="name-row">
          <IconChoice value={node.icon} onChange={(icon) => set({ icon }, 'Change icon')} />
          <TextField
            label="Name"
            value={node.name}
            onCommit={(name) => set({ name: name.trim() || node.name }, 'Rename node')}
          />
        </div>
        <Field label="Description">
          {(id) => (
            <TextField
              id={id}
              multiline
              maxLength={2000}
              value={node.description}
              onCommit={(description) => set({ description })}
            />
          )}
        </Field>
        <ColorChoice
          label="Color"
          optional
          value={node.color}
          onChange={(color) => set({ color }, 'Change color')}
        />
        <Ports node={node} />
        <MetaFields meta={node.meta} onChange={(meta) => set({ meta }, 'Edit details')} />
        <section className="actions">
          <Action id="connect" icon={Cable} />
          <Action id="trace" />
          <Action id="duplicate" label="Duplicate" />
        </section>
      </div>
    </>
  )
}

function IconChoice({ value, onChange }: { value: string; onChange: (icon: string) => void }) {
  const [open, setOpen] = useState(false)
  const Icon = iconComponent(value)
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger className="icon-button framed" aria-label="Change icon">
        <Icon size={16} strokeWidth={1.75} aria-hidden />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner sideOffset={6} align="start" className="layer">
          <Popover.Popup className="popup icon-grid" aria-label="Icons">
            {iconNames.map((name) => {
              const Each = iconComponent(name)
              return (
                <button
                  key={name}
                  type="button"
                  className="icon-button"
                  aria-label={name.replaceAll('-', ' ')}
                  aria-pressed={name === value}
                  onClick={() => {
                    onChange(name)
                    setOpen(false)
                  }}
                >
                  <Each size={16} strokeWidth={1.75} aria-hidden />
                </button>
              )
            })}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

/** The socket's shape as drawn on the node: round in, square out, diamond either way. */
export function SocketShape({ dir }: { dir: PortDir }) {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" className="socket">
      {dir === 'in' && <circle cx="7" cy="7" r="4.5" />}
      {dir === 'out' && <rect x="2.8" y="2.8" width="8.4" height="8.4" rx="1.4" />}
      {dir === 'both' && <path d="M7 1.6 12.4 7 7 12.4 1.6 7Z" />}
    </svg>
  )
}

function Ports({ node }: { node: Node }) {
  const ws = useWorkspace()
  const [open, setOpen] = useState<string | null>(null)
  const add = (dir: PortDir) => {
    const side: Side = dir === 'in' ? 'left' : 'right'
    const name = dir === 'in' ? 'Input' : 'Output'
    const id = ws.store.transact('Add port', (d) =>
      addPort(d, node.id, { name, dir, side, type: '', capacity: null }),
    )
    setOpen(id)
  }
  return (
    <section aria-label="Ports">
      <h3>Ports</h3>
      <ul className="ports">
        {node.ports.map((p) => (
          <PortRow
            key={p.id}
            node={node}
            port={p}
            open={open === p.id}
            onToggle={() => setOpen(open === p.id ? null : p.id)}
          />
        ))}
      </ul>
      <div className="split">
        <button type="button" className="button quiet-button" onClick={() => add('in')}>
          <Plus size={14} strokeWidth={1.75} aria-hidden />
          Input
        </button>
        <button type="button" className="button quiet-button" onClick={() => add('out')}>
          <Plus size={14} strokeWidth={1.75} aria-hidden />
          Output
        </button>
      </div>
    </section>
  )
}

function PortRow({
  node,
  port,
  open,
  onToggle,
}: {
  node: Node
  port: Port
  open: boolean
  onToggle: () => void
}) {
  const ws = useWorkspace()
  const used = useDoc(
    (d) =>
      Object.values(d.connections).filter(
        (c) => c.from.portId === port.id || c.to.portId === port.id,
      ).length,
  )
  const set = (fields: Partial<Omit<Port, 'id'>>) => {
    const cut = ws.store.transact('Edit port', (d) => updatePort(d, node.id, port.id, fields))
    if (cut.length > 0) {
      ws.notify(
        cut.length === 1
          ? 'One cable no longer fits and was unplugged. Undo brings it back.'
          : `${cut.length} cables no longer fit and were unplugged. Undo brings them back.`,
      )
    }
  }
  return (
    <li>
      <button type="button" className="port-row" aria-expanded={open} onClick={onToggle}>
        <SocketShape dir={port.dir} />
        <span>{port.name || 'Unnamed'}</span>
        <span className="quiet">
          {port.capacity === null ? used || '' : `${used} of ${port.capacity}`}
        </span>
        <ChevronRight size={14} className="chevron" aria-hidden />
      </button>
      {open && (
        <div className="port-fields">
          <Field label="Name">
            {(id) => (
              <TextField
                id={id}
                value={port.name}
                onCommit={(name) => set({ name: name.trim() })}
              />
            )}
          </Field>
          <Field label="Direction">
            {(id) => (
              <Choice
                id={id}
                value={port.dir}
                options={directions}
                onChange={(dir) => set({ dir })}
              />
            )}
          </Field>
          <Field label="Side">
            {(id) => (
              <Choice
                id={id}
                value={port.side}
                options={sides}
                onChange={(side) => set({ side })}
              />
            )}
          </Field>
          <Field label="Type">
            {(id) => (
              <TextField
                id={id}
                value={port.type}
                placeholder="Fits anything"
                maxLength={40}
                onCommit={(type) => set({ type: type.trim().toLowerCase() })}
              />
            )}
          </Field>
          <Field label="Most cables">
            {(id) => (
              <TextField
                id={id}
                value={port.capacity === null ? '' : String(port.capacity)}
                placeholder="No limit"
                maxLength={3}
                onCommit={(text) => {
                  const n = Number.parseInt(text, 10)
                  set({ capacity: n > 0 ? n : null })
                }}
              />
            )}
          </Field>
          <button
            type="button"
            className="button quiet-button"
            onClick={() => ws.store.transact('Remove port', (d) => removePort(d, node.id, port.id))}
          >
            Remove port
          </button>
        </div>
      )}
    </li>
  )
}

/** Free name and value pairs. */
function MetaFields({
  meta,
  onChange,
}: {
  meta: Record<string, string>
  onChange: (meta: Record<string, string>) => void
}) {
  const [adding, setAdding] = useState(false)
  const entries = Object.entries(meta)
  const without = (key: string) => Object.fromEntries(entries.filter(([k]) => k !== key))
  return (
    <section aria-label="Details">
      <h3>Details</h3>
      {entries.map(([key, value]) => (
        <div className="meta-row" key={key}>
          <span className="meta-key" title={key}>
            {key}
          </span>
          <TextField label={key} value={value} onCommit={(v) => onChange({ ...meta, [key]: v })} />
          <IconButton icon={X} label={`Remove ${key}`} onClick={() => onChange(without(key))} />
        </div>
      ))}
      {adding ? (
        <input
          type="text"
          aria-label="Name of the detail"
          placeholder="Name, such as Owner"
          maxLength={60}
          // biome-ignore lint/a11y/noAutofocus: it appears because the user asked to type here
          autoFocus
          onBlur={() => setAdding(false)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setAdding(false)
            if (e.key !== 'Enter') return
            const key = e.currentTarget.value.trim()
            if (key && !(key in meta)) onChange({ ...meta, [key]: '' })
            setAdding(false)
          }}
        />
      ) : (
        <button type="button" className="button quiet-button" onClick={() => setAdding(true)}>
          <Plus size={14} strokeWidth={1.75} aria-hidden />
          Add detail
        </button>
      )}
    </section>
  )
}

function EndRow({ end }: { end: Connection['from'] }) {
  const ws = useWorkspace()
  const node = useDoc((d) => d.nodes[end.nodeId])
  const port = useDoc((d) => findPort(d, end))
  if (!node || !port) return null
  return (
    <button
      type="button"
      className="row-button"
      onClick={() => {
        ws.select([node.id])
        ws.reveal(node)
      }}
    >
      <SocketShape dir={port.dir} />
      <span>{node.name}</span>
      <span className="quiet">{port.name}</span>
    </button>
  )
}

function ConnectionDetails({ connection: c }: { connection: Connection }) {
  const ws = useWorkspace()
  const doc = useDoc((d) => d)
  const set = (fields: Parameters<typeof updateConnection>[2], label = 'Edit connection') =>
    ws.store.transact(label, (d) => updateConnection(d, c.id, fields))
  const a = findPort(doc, c.from)
  const b = findPort(doc, c.to)
  const turnable = a?.dir === 'both' && b?.dir === 'both'
  const owner = bundleOf(doc, c.id)
  return (
    <>
      <Head title="Connection">
        <IconButton
          icon={Trash2}
          label="Disconnect"
          shortcut="delete"
          onClick={() => run(ws, 'delete')}
        />
      </Head>
      <div className="panel-body">
        <div className="ends">
          <EndRow end={c.from} />
          <EndRow end={c.to} />
        </div>
        <Field label="Label">
          {(id) => (
            <TextField
              id={id}
              value={c.label}
              onCommit={(label) => set({ label: label.trim() }, 'Label cable')}
            />
          )}
        </Field>
        <Field label="Category">
          {(id) => (
            <TextField
              id={id}
              value={c.category}
              onCommit={(category) => set({ category: category.trim() })}
            />
          )}
        </Field>
        <ColorChoice
          label="Color"
          value={c.color}
          onChange={(color) => set({ color }, 'Change color')}
        />
        {turnable && (
          <section>
            <Toggle
              label="Has a direction"
              checked={c.directed}
              onChange={(directed) => set({ directed })}
            />
            {c.directed && (
              <button
                type="button"
                className="row-button"
                onClick={() =>
                  ws.store.transact('Reverse connection', (d) => reverseConnection(d, c.id))
                }
              >
                <ArrowLeftRight size={16} strokeWidth={1.75} aria-hidden />
                <span>Reverse direction</span>
              </button>
            )}
          </section>
        )}
        <SlackField connection={c} />
        <MetaFields meta={c.meta} onChange={(meta) => set({ meta }, 'Edit details')} />
        <section className="actions">
          <Action id="reset-cable" />
          <Action id="trace" />
          {owner && <Action id="unbundle" />}
        </section>
      </div>
    </>
  )
}

const slackChoices = [
  { value: 'default', label: 'Workspace default' },
  { value: '0', label: 'Tight' },
  { value: '0.05', label: 'Relaxed' },
  { value: '0.15', label: 'Loose' },
  { value: '0.35', label: 'Very loose' },
] as const

function SlackField({ connection: c }: { connection: Connection }) {
  const ws = useWorkspace()
  const value = c.cable.slack === null ? 'default' : String(c.cable.slack)
  return (
    <Field label="Length">
      {(id) => (
        <Choice
          id={id}
          value={value}
          options={slackChoices}
          onChange={(v) =>
            ws.store.transact('Change length', (d) => {
              const { cable } = d.connections[c.id]
              cable.slack = v === 'default' ? null : Number(v)
              cable.path = []
            })
          }
        />
      )}
    </Field>
  )
}

function GroupDetails({ group }: { group: Group }) {
  const ws = useWorkspace()
  const members = membersOf(
    useDoc((d) => d),
    group.id,
  )
  return (
    <>
      <Head title="Group">
        <IconButton
          icon={Trash2}
          label="Ungroup"
          shortcut="ungroup"
          onClick={() => run(ws, 'ungroup')}
        />
      </Head>
      <div className="panel-body">
        <Field label="Name">
          {(id) => (
            <TextField
              id={id}
              value={group.name}
              onCommit={(name) =>
                ws.store.transact('Rename group', (d) => renameGroup(d, group.id, name.trim()))
              }
            />
          )}
        </Field>
        <section aria-label="Members">
          <h3>Nodes</h3>
          <ul>
            {members.map((n) => (
              <li key={n.id} className="member">
                <button type="button" className="row-button" onClick={() => ws.select([n.id])}>
                  <span>{n.name}</span>
                </button>
                <IconButton
                  icon={X}
                  label={`Take ${n.name} out of the group`}
                  onClick={() => ws.store.transact('Leave group', (d) => leaveGroup(d, [n.id]))}
                />
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  )
}

function ClipDetails({ connection, clip }: { connection: Connection; clip: Clip }) {
  const ws = useWorkspace()
  return (
    <>
      <Head title="Clip">
        <IconButton
          icon={Trash2}
          label="Remove clip"
          shortcut="delete"
          onClick={() => run(ws, 'delete')}
        />
      </Head>
      <div className="panel-body">
        <Toggle
          label="Locked in place"
          checked={clip.locked}
          onChange={(locked) =>
            ws.store.transact('Lock clip', (d) => setClipLocked(d, connection.id, clip.id, locked))
          }
        />
        <section className="actions">
          <button type="button" className="row-button" onClick={() => ws.select([connection.id])}>
            <span>Select its cable</span>
          </button>
        </section>
      </div>
    </>
  )
}

function TieDetails({ bundle }: { bundle: Bundle; tie: Clip }) {
  const ws = useWorkspace()
  const doc = useDoc((d) => d)
  const name = (id: string) => {
    const c = doc.connections[id]
    return c.label || `${doc.nodes[c.from.nodeId].name} to ${doc.nodes[c.to.nodeId].name}`
  }
  return (
    <>
      <Head title="Bundle">
        <IconButton
          icon={Trash2}
          label="Remove tie"
          shortcut="delete"
          onClick={() => run(ws, 'delete')}
        />
      </Head>
      <div className="panel-body">
        <Field label="Name">
          {(id) => (
            <TextField
              id={id}
              value={bundle.name}
              onCommit={(next) =>
                ws.store.transact('Rename bundle', (d) => {
                  d.bundles[bundle.id].name = next.trim()
                })
              }
            />
          )}
        </Field>
        <section aria-label="Cables">
          <h3>Cables</h3>
          <ul>
            {bundle.members.map((id) => (
              <li key={id}>
                <button type="button" className="row-button" onClick={() => ws.select([id])}>
                  <i className="swatch" data-color={doc.connections[id].color} />
                  <span>{name(id)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
        <section className="actions">
          <Action id="unbundle" label="Release all cables" />
        </section>
      </div>
    </>
  )
}

const alignments: [string, LucideIcon][] = [
  ['align-left', AlignStartVertical],
  ['align-center', AlignCenterVertical],
  ['align-right', AlignEndVertical],
  ['align-top', AlignStartHorizontal],
  ['align-middle', AlignCenterHorizontal],
  ['align-bottom', AlignEndHorizontal],
  ['distribute-x', AlignHorizontalSpaceAround],
  ['distribute-y', AlignVerticalSpaceAround],
]

function Several({ found }: { found: Picked }) {
  const ws = useWorkspace()
  const { nodes, connections, clips, ties, groups } = found
  const words = [
    count(nodes.length, 'node'),
    count(connections.length, 'cable'),
    count(groups.length, 'group'),
    count(clips.length, 'clip'),
    count(ties.length, 'tie'),
  ].filter(Boolean)
  const same = <T,>(values: T[]) => (new Set(values).size === 1 ? values[0] : null)
  return (
    <>
      <Head title={words.join(', ')}>
        <IconButton
          icon={Trash2}
          label="Delete all"
          shortcut="delete"
          onClick={() => run(ws, 'delete')}
        />
      </Head>
      <div className="panel-body">
        {nodes.length > 1 && (
          <div className="align-row">
            {alignments.map(([id, icon]) => (
              <IconButton
                key={id}
                icon={icon}
                label={command(id).label}
                disabled={!canRun(ws, command(id))}
                onClick={() => run(ws, id)}
              />
            ))}
          </div>
        )}
        {connections.length > 0 && (
          <ColorChoice
            label="Cable color"
            value={same(connections.map((c) => c.color))}
            onChange={(color) =>
              ws.store.transact('Change color', (d) => {
                for (const c of connections) updateConnection(d, c.id, { color })
              })
            }
          />
        )}
        {nodes.length > 0 && (
          <ColorChoice
            label="Node color"
            optional
            value={same(nodes.map((n) => n.color))}
            onChange={(color) =>
              ws.store.transact('Change color', (d) => {
                for (const n of nodes) updateNode(d, n.id, { color })
              })
            }
          />
        )}
        <section className="actions">
          {connections.length > 1 && <Action id="bundle" icon={Cable} />}
          {connections.length > 0 && <Action id="reset-cable" label="Straighten cables" />}
          {nodes.length > 0 && <Action id="group" />}
          {nodes.length > 0 && <Action id="duplicate" label="Duplicate" />}
          <Action id="trace" icon={ArrowRight} />
        </section>
      </div>
    </>
  )
}

const count = (n: number, word: string) => (n === 0 ? '' : `${n} ${word}${n === 1 ? '' : 's'}`)
