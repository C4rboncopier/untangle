import { CSPProvider } from '@base-ui/react/csp-provider'
import { Tooltip } from '@base-ui/react/tooltip'
import { useEffect, useRef, useState } from 'react'
import { acceptDrops } from '../app/files'
import type { Workspace } from '../app/workspace'
import { listenForKeys } from '../interaction/keys'
import { WorkspaceContext } from './context'
import { Dialogs } from './Dialogs'
import { Inspector } from './Inspector'
import { Library } from './Library'
import { Menus } from './Menus'
import { Outline } from './Outline'
import { Empty, Hint, LayoutBar, Notice, Rename } from './Overlays'
import { TopBar } from './TopBar'

/** Phones and closing tabs give no second chance, so save as soon as the page is hidden. */
function saveOnLeave(ws: Workspace): () => void {
  const save = () => {
    if (document.visibilityState === 'hidden') ws.session.save()
  }
  const now = () => ws.session.save()
  document.addEventListener('visibilitychange', save)
  addEventListener('pagehide', now)
  return () => {
    document.removeEventListener('visibilitychange', save)
    removeEventListener('pagehide', now)
  }
}

export function App({ workspace }: { workspace: Workspace }) {
  const host = useRef<HTMLDivElement>(null)
  const [state, setState] = useState<'starting' | 'ready' | 'failed'>('starting')

  useEffect(() => {
    let stop = () => {}
    let gone = false
    workspace
      .attach(host.current!)
      .then(() => {
        if (gone) return
        const stops = [
          listenForKeys(workspace),
          acceptDrops(workspace),
          workspace.shown.subscribe(() => workspace.session.viewMoved()),
          saveOnLeave(workspace),
        ]
        stop = () => {
          for (const each of stops) each()
        }
        setState('ready')
      })
      .catch((error) => {
        console.error(error)
        setState('failed')
      })
    return () => {
      gone = true
      stop()
      workspace.destroy()
    }
  }, [workspace])

  return (
    <WorkspaceContext value={workspace}>
      <CSPProvider disableStyleElements>
        <Tooltip.Provider delay={500}>
          {state === 'ready' && <TopBar />}
          <main className="table" ref={host}>
            {state === 'ready' && (
              <>
                <Empty />
                <Rename />
                <Library />
                <Outline />
                <Inspector />
                <Hint />
                <Notice />
                <LayoutBar />
              </>
            )}
            {state === 'failed' && (
              <div className="empty">
                <p>
                  Untangle needs WebGL to draw, and this browser has it turned off. Turn on hardware
                  acceleration in the browser settings, then reload.
                </p>
              </div>
            )}
          </main>
          {state === 'ready' && (
            <>
              <Menus />
              <Dialogs />
            </>
          )}
        </Tooltip.Provider>
      </CSPProvider>
    </WorkspaceContext>
  )
}
