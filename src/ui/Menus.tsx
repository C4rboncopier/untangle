import { Menu } from '@base-ui/react/menu'
import { useEffect, useMemo, useRef } from 'react'
import { canRun, command } from '../app/commands'
import { portsFit } from '../app/workspace'
import { addTie, bundleOf } from '../document/ops'
import { findPort } from '../document/rules'
import { pick } from '../document/select'
import { iconComponent } from '../presets/icons'
import { presets } from '../presets/nodes'
import { useUi, useWorkspace } from './context'
import { CommandItem } from './TopBar'

const forTable = ['add-node', 'paste', 'select-all', '', 'fit', 'grid']
const forNodes = [
  'rename',
  'connect',
  'trace',
  '',
  'copy',
  'duplicate',
  'group',
  'ungroup',
  'lock',
  '',
  'delete',
]
const forCables = ['trace', 'bundle', 'unbundle', '', 'reset-cable', 'raise-cable', '', 'delete']
const forFasteners = ['lock', 'unbundle', '', 'delete']
const forGroups = ['rename', 'ungroup']

/** The right-click menu, and the menu offered when a cable is dropped on the empty table. */
export function Menus() {
  const ws = useWorkspace()
  const menu = useUi((s) => s.menu)
  // Keeps the contents while the menu fades out.
  const last = useRef(menu)
  if (menu) last.current = menu
  const shown = menu ?? last.current

  const anchor = useMemo(() => {
    if (!shown) return null
    const box = shown.kind === 'create' ? ws.host.getBoundingClientRect() : { x: 0, y: 0 }
    return { getBoundingClientRect: () => new DOMRect(shown.x + box.x, shown.y + box.y, 0, 0) }
  }, [shown, ws])

  useEffect(() => {
    if (!menu) ws.endDraft()
  }, [menu, ws])

  if (!shown) return null
  return (
    <Menu.Root
      open={menu !== null}
      modal={false}
      onOpenChange={(open) => {
        if (!open) ws.ui.setState({ menu: null })
      }}
    >
      <Menu.Portal>
        <Menu.Positioner
          anchor={anchor}
          side="bottom"
          align="start"
          sideOffset={shown.kind === 'create' ? 10 : 2}
          className="layer"
        >
          <Menu.Popup
            className="popup"
            finalFocus={() => (ws.ui.getState().renaming ? false : ws.scene.canvas)}
          >
            {shown.kind === 'context' ? <ContextItems /> : <CreateItems />}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}

function ContextItems() {
  const ws = useWorkspace()
  const menu = useUi((s) => s.menu)
  const { nodes, connections, clips, ties, groups } = pick(ws.doc, ws.selected)
  const ids = nodes.length
    ? forNodes
    : connections.length
      ? forCables
      : clips.length + ties.length
        ? forFasteners
        : groups.length
          ? forGroups
          : forTable
  // Items that can't apply to this selection are left out, and so are the gaps they leave.
  const usable = ids.filter((id) => !id || canRun(ws, command(id)))
  const items = usable.filter((id, i) => id || (i > 0 && usable[i - 1] && i < usable.length - 1))
  const cable = connections.length === 1 && nodes.length === 0 ? connections[0] : null
  const owner = cable && bundleOf(ws.doc, cable.id)
  const at = menu?.at
  return (
    <>
      {cable && at && (
        <>
          <Menu.Item className="menu-item" onClick={() => ws.pointer.clipCable(cable.id, at)}>
            <span>Add clip here</span>
          </Menu.Item>
          {owner && (
            <Menu.Item
              className="menu-item"
              onClick={() => ws.store.transact('Add tie', (d) => addTie(d, owner.id, at))}
            >
              <span>Add tie here</span>
            </Menu.Item>
          )}
          <Menu.Separator className="separator" />
        </>
      )}
      {items.map((id, i) =>
        id ? (
          <CommandItem key={id} id={id} />
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: gaps have no identity of their own
          <Menu.Separator key={`gap-${i}`} className="separator" />
        ),
      )}
    </>
  )
}

function CreateItems() {
  const ws = useWorkspace()
  const menu = useUi((s) => s.menu)
  const from = menu?.kind === 'create' ? findPort(ws.doc, menu.from) : null
  const at = menu?.at
  if (!from || !at) return null
  const fits = presets.filter((t) => t.ports.some((p) => portsFit(from, p)))
  return (
    <Menu.Group>
      <Menu.GroupLabel className="list-heading">Connect to a new</Menu.GroupLabel>
      {fits.map((t) => {
        const Icon = iconComponent(t.icon)
        return (
          <Menu.Item key={t.preset} className="menu-item" onClick={() => ws.createConnected(t, at)}>
            <Icon size={16} strokeWidth={1.75} aria-hidden />
            <span>{t.name}</span>
          </Menu.Item>
        )
      })}
    </Menu.Group>
  )
}
