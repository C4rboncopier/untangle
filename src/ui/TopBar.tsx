import { Menu } from '@base-ui/react/menu'
import {
  Cable,
  ChevronDown,
  Moon,
  Plus,
  Redo2,
  Search,
  Settings2,
  Sun,
  TriangleAlert,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { useId, useState } from 'react'
import { useStore } from 'zustand'
import { command, run } from '../app/commands'
import { useDoc, useSettings, useUi, useView, useWorkspace } from './context'
import { BarButton, IconButton, Keys } from './controls'
import { Status } from './Workspaces'

export function TopBar() {
  const ws = useWorkspace()
  const canUndo = useDoc(() => ws.store.canUndo)
  const canRedo = useDoc(() => ws.store.canRedo)
  const name = useDoc((d) => d.name)
  const sound = useSettings((s) => s.sound)
  useSettings((s) => s.theme)
  const dark = ws.theme === 'dark'
  const failed = useStore(ws.session.state, (s) => s.saving === 'failed')
  const proposing = useUi((s) => s.proposal !== null)
  const canUntangle = useDoc((d) => Object.keys(d.nodes).length > 1) && !proposing
  return (
    <header className="topbar">
      <WorkspaceMenu name={name} />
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
      <BarButton
        icon={Plus}
        label="Add node"
        shortcut="library"
        onClick={() => run(ws, 'library')}
      />
      <BarButton
        icon={Cable}
        label="Untangle"
        shortcut="untangle"
        disabled={!canUntangle}
        onClick={() => run(ws, 'untangle')}
      />
      <div className="spacer" />
      {failed && (
        <button type="button" className="button framed" onClick={() => run(ws, 'export')}>
          <TriangleAlert size={16} strokeWidth={1.75} aria-hidden />
          Not saved. Export a file
        </button>
      )}
      <BarButton
        icon={Search}
        label="Find or run"
        shortcut="commands"
        className="find"
        onClick={() => run(ws, 'commands')}
      >
        <Keys chord="mod+k" />
      </BarButton>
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

function WorkspaceMenu({ name }: { name: string }) {
  const ws = useWorkspace()
  const [renaming, setRenaming] = useState(false)
  const status = useId()
  if (renaming) {
    const finish = (next: string | null) => {
      setRenaming(false)
      const text = next?.trim()
      if (text && text !== name) {
        ws.store.transact('Rename workspace', (d) => {
          d.name = text
        })
      }
    }
    return (
      <input
        type="text"
        className="workspace-rename"
        aria-label="Workspace name"
        defaultValue={name}
        maxLength={120}
        // biome-ignore lint/a11y/noAutofocus: it appears because the user asked to rename
        autoFocus
        onFocus={(e) => e.currentTarget.select()}
        onBlur={(e) => finish(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') finish(e.currentTarget.value)
          if (e.key === 'Escape') finish(null)
        }}
      />
    )
  }
  return (
    <Menu.Root>
      <Menu.Trigger className="button workspace-name">
        <h1>{name}</h1>
        <ChevronDown size={14} aria-hidden />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner sideOffset={6} align="start" className="layer">
          {/* Plain text between menu items is skipped by screen readers, so it describes the menu. */}
          <Menu.Popup className="popup" aria-describedby={status}>
            <Status id={status} />
            <Menu.Separator className="separator" />
            <Menu.Item
              className="menu-item"
              // Once the menu has closed and given focus back, or the field would lose it.
              onClick={() => setTimeout(() => setRenaming(true), 0)}
            >
              <span>Rename</span>
            </Menu.Item>
            <CommandItem id="new-workspace" />
            <CommandItem id="duplicate-workspace" />
            <CommandItem id="workspaces" />
            <CommandItem id="versions" />
            <CommandItem id="analysis" />
            <Menu.Separator className="separator" />
            <CommandItem id="import" />
            <CommandItem id="export" />
            <CommandItem id="export-image" />
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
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
