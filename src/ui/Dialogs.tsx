import { Dialog } from '@base-ui/react/dialog'
import { X } from 'lucide-react'
import { type ReactNode, useMemo, useState } from 'react'
import { canRun, commands, run } from '../app/commands'
import type { Dialog as DialogName } from '../app/ui'
import { connect } from '../document/ops'
import { canConnect } from '../document/rules'
import type { End } from '../document/types'
import { iconComponent } from '../presets/icons'
import type { Settings } from '../settings/settings'
import { soundNames } from '../settings/settings'
import { Analysis } from './Analysis'
import { useDoc, useSettings, useUi, useWorkspace } from './context'
import { Choice, Field, IconButton, Keys, Toggle } from './controls'
import { SocketShape } from './Inspector'
import { SearchList } from './SearchList'
import { Versions, Workspaces } from './Workspaces'

/** The one dialog that can be open at a time. */
export function Dialogs() {
  const ws = useWorkspace()
  const dialog = useUi((s) => s.dialog)
  const close = () => ws.ui.setState({ dialog: null })
  const body = dialog && contents[dialog]
  return (
    <Dialog.Root open={dialog !== null} onOpenChange={(open) => !open && close()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="backdrop" />
        <Dialog.Popup
          className="dialog"
          data-kind={dialog}
          initialFocus={firstControl}
          finalFocus={() => (ws.ui.getState().renaming ? false : ws.scene.canvas)}
        >
          {body && (
            <>
              <div className={body.bare ? 'sr-only' : 'panel-head'}>
                <Dialog.Title>{body.title}</Dialog.Title>
                {!body.bare && <Dialog.Close render={<IconButton icon={X} label="Close" />} />}
              </div>
              <body.Content close={close} />
            </>
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

/** Starts in the content. On the close button, its tooltip would open and take the first Escape. */
function firstControl(): HTMLElement | true {
  return (
    document.querySelector<HTMLElement>(
      '.dialog .panel-body :is(button, input, select, [tabindex="0"])',
    ) ?? true
  )
}

interface ContentProps {
  close: () => void
}

function Find({ close }: ContentProps) {
  const ws = useWorkspace()
  const doc = useDoc((d) => d)
  const items = useMemo(
    () => [
      ...commands
        .filter((c) => c.id !== 'commands' && !c.id.startsWith('nudge') && canRun(ws, c))
        .map((c) => ({
          key: c.id,
          label: c.label,
          section: 'Actions',
          end: c.keys?.[0] && <Keys chord={c.keys[0]} />,
          onPick: () => {
            close()
            run(ws, c.id)
          },
        })),
      ...Object.values(doc.nodes).map((n) => {
        const Icon = iconComponent(n.icon)
        return {
          key: n.id,
          label: n.name,
          detail: n.description.slice(0, 60),
          section: 'Nodes',
          icon: <Icon size={16} strokeWidth={1.75} aria-hidden />,
          onPick: () => {
            close()
            ws.select([n.id])
            ws.reveal(n)
          },
        }
      }),
      ...Object.values(doc.connections)
        .filter((c) => c.label)
        .map((c) => ({
          key: c.id,
          label: c.label,
          detail: `${doc.nodes[c.from.nodeId].name} to ${doc.nodes[c.to.nodeId].name}`,
          section: 'Connections',
          icon: <i className="swatch" data-color={c.color} />,
          onPick: () => {
            close()
            ws.select([c.id])
            const a = doc.nodes[c.from.nodeId]
            ws.reveal(a)
          },
        })),
    ],
    [ws, doc, close],
  )
  return (
    <SearchList
      items={items}
      label="Find or run"
      placeholder="Find a node or run an action"
      empty="Nothing matches."
    />
  )
}

/** Connects two ports without dragging. */
function Connect({ close }: ContentProps) {
  const ws = useWorkspace()
  const doc = useDoc((d) => d)
  const chosen = ws.picked().nodes[0]
  const [from, setFrom] = useState<End | null>(() =>
    chosen?.ports.length === 1 ? { nodeId: chosen.id, portId: chosen.ports[0].id } : null,
  )
  const ports = Object.values(doc.nodes).flatMap((n) =>
    n.ports.map((p) => ({ n, p, end: { nodeId: n.id, portId: p.id } })),
  )
  const item = ({ n, p }: (typeof ports)[number], onPick: () => void) => ({
    key: p.id,
    label: `${n.name}, ${p.name || 'unnamed port'}`,
    detail: { in: 'input', out: 'output', both: 'either way' }[p.dir],
    icon: <SocketShape dir={p.dir} />,
    onPick,
  })
  if (!from) {
    const starts = ports.filter((e) => !chosen || e.n.id === chosen.id)
    return (
      <SearchList
        key="from"
        items={starts.map((e) => item(e, () => setFrom(e.end)))}
        label="Connect from"
        placeholder={chosen ? `Connect from which port of ${chosen.name}?` : 'Connect from'}
        empty={chosen ? 'This node has no ports. Add one first.' : 'Nothing matches.'}
      />
    )
  }
  const start = ports.find((e) => e.p.id === from.portId)
  const fits = ports.filter((e) => canConnect(doc, from, e.end).ok)
  return (
    <SearchList
      key="to"
      items={fits.map((e) =>
        item(e, () => {
          close()
          const id = ws.store.transact('Connect', (d) => connect(d, from, e.end, ws.nextColor()))
          if (!id) return
          ws.select([id])
          ws.sound('seat')
        }),
      )}
      label="Connect to"
      placeholder={`Connect ${start?.n.name ?? ''}, ${start?.p.name ?? ''} to`}
      empty="No free port fits. Check directions, types and limits."
    />
  )
}

function Shortcuts() {
  const groups = ['Edit', 'Cables', 'Arrange', 'View', 'Workspace'] as const
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: with no control inside, only this lets the keyboard scroll it
    <section className="panel-body columns" tabIndex={0} aria-label="Shortcuts">
      <section>
        <h3>On the table</h3>
        <dl className="keys">
          {[
            ['Double-click the table', 'Add a node'],
            ['Double-click a cable', 'Add a clip'],
            ['Double-click it', 'Remove a clip or tie'],
            ['Drag from a port', 'Connect'],
            ['Drag a plug away', 'Disconnect'],
            ['Hold Space and drag', 'Move the view'],
            ['Shift and click', 'Select more'],
            ['Alt while dragging', 'Ignore snapping'],
          ].map(([how, what]) => (
            <div key={how}>
              <dt>{what}</dt>
              <dd>{how}</dd>
            </div>
          ))}
        </dl>
      </section>
      {groups.map((group) => {
        const list = commands.filter((c) => c.group === group && c.keys)
        if (list.length === 0) return null
        return (
          <section key={group}>
            <h3>{group}</h3>
            <dl className="keys">
              {list.map((c) => (
                <div key={c.id}>
                  <dt>{c.label}</dt>
                  <dd>
                    <Keys chord={c.keys![0]} />
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        )
      })}
    </section>
  )
}

const soundLabels: Record<(typeof soundNames)[number], string> = {
  seat: 'Plugging in',
  unplug: 'Unplugging',
  grab: 'Picking up a cable',
  fasten: 'Clips and ties',
  place: 'Putting down a node',
  refuse: 'A plug that does not fit',
}

function SettingsForm() {
  const ws = useWorkspace()
  const s = useSettings((all) => all)
  const doc = useDoc((d) => d.settings)
  const set = (change: Partial<Settings>) => ws.settings.setState(change)
  return (
    <div className="panel-body columns">
      <section>
        <h3>Appearance</h3>
        <Field label="Theme">
          {(id) => (
            <Choice
              id={id}
              value={s.theme}
              options={[
                { value: 'system', label: 'Same as system' },
                { value: 'dark', label: 'Dark' },
                { value: 'light', label: 'Light' },
              ]}
              onChange={(theme) => set({ theme })}
            />
          )}
        </Field>
        <Field label="Text size">
          {(id) => (
            <Choice
              id={id}
              value={String(s.textScale)}
              options={[
                { value: '1', label: 'Normal' },
                { value: '1.15', label: 'Large' },
                { value: '1.3', label: 'Larger' },
              ]}
              onChange={(v) => set({ textScale: Number(v) })}
            />
          )}
        </Field>
        <Field label="Movement">
          {(id) => (
            <Choice
              id={id}
              value={s.motion}
              options={[
                { value: 'system', label: 'Same as system' },
                { value: 'full', label: 'Full' },
                { value: 'reduced', label: 'Reduced' },
              ]}
              onChange={(motion) => set({ motion })}
            />
          )}
        </Field>
        <Toggle
          label="Higher contrast"
          checked={s.highContrast}
          onChange={(highContrast) => set({ highContrast })}
        />
      </section>
      <section>
        <h3>Snapping</h3>
        <Toggle
          label="Ports draw plugs in"
          checked={s.magneticPorts}
          onChange={(magneticPorts) => set({ magneticPorts })}
        />
        <Toggle
          label="Line nodes up"
          checked={s.alignNodes}
          onChange={(alignNodes) => set({ alignNodes })}
        />
        <Field label="Grid in this workspace">
          {(id) => (
            <Choice
              id={id}
              value={String(doc.grid ?? 'off')}
              options={[
                { value: 'off', label: 'Off' },
                { value: '8', label: 'Fine' },
                { value: '16', label: 'Medium' },
                { value: '32', label: 'Coarse' },
              ]}
              onChange={(v) =>
                ws.store.transact('Grid', (d) => {
                  d.settings.grid = v === 'off' ? null : Number(v)
                })
              }
            />
          )}
        </Field>
      </section>
      <section>
        <h3>Sound</h3>
        <Toggle label="Sounds" checked={s.sound} onChange={(sound) => set({ sound })} />
        <Field label="Volume">
          {(id) => (
            <input
              id={id}
              type="range"
              min={0}
              max={1}
              step={0.05}
              disabled={!s.sound}
              value={s.volume}
              onChange={(e) => set({ volume: Number(e.target.value) })}
              onPointerUp={() => ws.sound('seat')}
            />
          )}
        </Field>
        {s.sound &&
          soundNames.map((name) => (
            <Toggle
              key={name}
              label={soundLabels[name]}
              checked={!s.mutedSounds.includes(name)}
              onChange={(on) => {
                const rest = s.mutedSounds.filter((n) => n !== name)
                set({ mutedSounds: on ? rest : [...rest, name] })
              }}
            />
          ))}
      </section>
    </div>
  )
}

const contents: Partial<
  Record<DialogName, { title: string; bare?: boolean; Content: (props: ContentProps) => ReactNode }>
> = {
  commands: { title: 'Find or run', bare: true, Content: Find },
  connect: { title: 'Connect', bare: true, Content: Connect },
  shortcuts: { title: 'Keyboard shortcuts', Content: Shortcuts },
  settings: { title: 'Settings', Content: SettingsForm },
  workspaces: { title: 'Workspaces', Content: Workspaces },
  analysis: { title: 'Overview', Content: Analysis },
  versions: { title: 'Earlier versions', Content: Versions },
}
