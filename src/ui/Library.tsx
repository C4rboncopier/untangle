import { X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { NodeTemplate } from '../document/types'
import { iconComponent } from '../presets/icons'
import { presetGroups } from '../presets/nodes'
import { useUi, useWorkspace } from './context'
import { IconButton } from './controls'

/** Nodes to add, by click or by dragging onto the table. */
export function Library() {
  const ws = useWorkspace()
  const open = useUi((s) => s.side === 'library')
  const first = useRef<HTMLButtonElement>(null)
  /** The click that follows a drag must not add a second node. */
  const dragged = useRef(false)
  useEffect(() => {
    if (open) first.current?.focus()
  }, [open])
  if (!open) return null

  const close = () => {
    ws.ui.setState({ side: null })
    ws.scene.canvas.focus()
  }

  /** Follows the pointer from the list to the table and adds the node where it is let go. */
  const carry = (template: NodeTemplate) => (e: React.PointerEvent<HTMLButtonElement>) => {
    dragged.current = false
    if (e.button !== 0) return
    const button = e.currentTarget
    const from = { x: e.clientX, y: e.clientY }
    let ghost: HTMLElement | null = null
    const stop = new AbortController()
    const { signal } = stop
    button.setPointerCapture(e.pointerId)
    const place = (p: PointerEvent) => {
      if (!ghost) {
        if (Math.hypot(p.clientX - from.x, p.clientY - from.y) < 6) return
        ghost = document.createElement('div')
        ghost.className = 'ghost'
        ghost.textContent = template.name
        document.body.append(ghost)
      }
      ghost.style.translate = `${p.clientX}px ${p.clientY}px`
    }
    const done = (p: PointerEvent) => {
      stop.abort()
      if (!ghost) return
      ghost.remove()
      dragged.current = true
      const box = ws.scene.canvas.getBoundingClientRect()
      if (
        p.type !== 'pointerup' ||
        document.elementFromPoint(p.clientX, p.clientY) !== ws.scene.canvas
      ) {
        return
      }
      const at = ws.view.toWorld({ x: p.clientX - box.left, y: p.clientY - box.top })
      ws.createNode(template, at)
    }
    button.addEventListener('pointermove', place, { signal })
    button.addEventListener('pointerup', done, { signal })
    button.addEventListener('pointercancel', done, { signal })
  }

  return (
    <aside className="panel side" aria-label="Node library">
      <div className="panel-head">
        <h2>Nodes</h2>
        <IconButton icon={X} label="Close" onClick={close} />
      </div>
      <div className="panel-body">
        {presetGroups.map((group, g) => (
          <section key={group.name}>
            <h3>{group.name}</h3>
            <ul>
              {group.items.map((t, i) => {
                const Icon = iconComponent(t.icon)
                return (
                  <li key={t.preset}>
                    <button
                      type="button"
                      className="menu-item"
                      ref={g + i === 0 ? first : undefined}
                      onPointerDown={carry(t)}
                      onClick={() => dragged.current || ws.createNode(t, ws.freeSpot(), false)}
                      onKeyDown={(e) => e.key === 'Escape' && close()}
                    >
                      <Icon size={16} strokeWidth={1.75} aria-hidden />
                      <span>{t.name}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </div>
    </aside>
  )
}
