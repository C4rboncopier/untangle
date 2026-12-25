import { Menu } from '@base-ui/react/menu'
import {
  ChevronDown,
  Moon,
  Plus,
  Redo2,
  Search,
  Settings2,
  Sun,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { command, run } from '../app/commands'
import { useDoc, useSettings, useView, useWorkspace } from './context'
import { IconButton, Keys } from './controls'

export function TopBar() {
  const ws = useWorkspace()
  const canUndo = useDoc(() => ws.store.canUndo)
  const canRedo = useDoc(() => ws.store.canRedo)
  const name = useDoc((d) => d.name)
  const sound = useSettings((s) => s.sound)
  useSettings((s) => s.theme)
  const dark = ws.theme === 'dark'
  return (
    <header className="topbar">
      <h1 className="workspace-name">{name}</h1>
      <div className="cluster">
        <IconButton
          icon={Undo2}
          label={ws.store.undoLabel ? `Undo ${ws.store.undoLabel.toLowerCase()}` : 'Undo'}
          shortcut="undo"
          disabled={!canUndo}
          onClick={() => run(ws, 'undo')}
        />
        <IconButton
          icon={Redo2}
          label={ws.store.redoLabel ? `Redo ${ws.store.redoLabel.toLowerCase()}` : 'Redo'}
          shortcut="redo"
          disabled={!canRedo}
          onClick={() => run(ws, 'redo')}
        />
      </div>
      <button type="button" className="button" onClick={() => run(ws, 'library')}>
        <Plus size={16} strokeWidth={1.75} aria-hidden />
        Add node
      </button>
      <div className="spacer" />
      <button type="button" className="find" onClick={() => run(ws, 'commands')}>
        <Search size={14} strokeWidth={1.75} aria-hidden />
        Find or run
        <Keys chord="mod+k" />
      </button>
      <ZoomMenu />
      <div className="cluster">
        <IconButton
          icon={sound ? Volume2 : VolumeX}
          label={sound ? 'Mute sounds' : 'Turn sounds on'}
          onClick={() => ws.settings.setState({ sound: !sound })}
        />
        <IconButton
          icon={dark ? Sun : Moon}
          label={dark ? 'Use light mode' : 'Use dark mode'}
          onClick={() => ws.settings.setState({ theme: dark ? 'light' : 'dark' })}
        />
        <IconButton
          icon={Settings2}
          label="Settings"
          shortcut="settings"
          onClick={() => run(ws, 'settings')}
        />
      </div>
    </header>
  )
}

function ZoomMenu() {
  const zoom = useView((v) => Math.round(v.zoom * 100))
  return (
    <Menu.Root>
      <Menu.Trigger className="button zoom" aria-label={`Zoom, ${zoom}%`}>
        {zoom}%
        <ChevronDown size={14} aria-hidden />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner sideOffset={6} align="end" className="layer">
          <Menu.Popup className="popup">
            {['zoom-in', 'zoom-out', 'zoom-reset', 'fit', 'fit-selection'].map((id) => (
              <CommandItem key={id} id={id} />
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}

/** A menu row that runs a command, greyed out when it can't. */
export function CommandItem({ id, label }: { id: string; label?: string }) {
  const ws = useWorkspace()
  const c = command(id)
  return (
    <Menu.Item className="menu-item" disabled={!(c.when?.(ws) ?? true)} onClick={() => run(ws, id)}>
      <span>{label ?? c.label}</span>
      {c.keys?.[0] && (
        <span className="menu-end">
          <Keys chord={c.keys[0]} />
        </span>
      )}
    </Menu.Item>
  )
}
