import { Tooltip } from '@base-ui/react/tooltip'
import { useEffect, useRef, useState } from 'react'
import type { Workspace } from '../app/workspace'
import { listenForKeys } from '../interaction/keys'
import { WorkspaceContext } from './context'
import { Dialogs } from './Dialogs'
import { Inspector } from './Inspector'
import { Library } from './Library'
import { Menus } from './Menus'
import { Empty, Hint, Notice, Rename } from './Overlays'
import { TopBar } from './TopBar'

export function App({ workspace }: { workspace: Workspace }) {
  const host = useRef<HTMLDivElement>(null)
  const [state, setState] = useState<'starting' | 'ready' | 'failed'>('starting')

  useEffect(() => {
    let stopKeys = () => {}
    let gone = false
    workspace
      .attach(host.current!)
      .then(() => {
        if (gone) return
        stopKeys = listenForKeys(workspace)
        setState('ready')
      })
      .catch((error) => {
        console.error(error)
        setState('failed')
      })
    return () => {
      gone = true
      stopKeys()
      workspace.destroy()
    }
  }, [workspace])

  return (
    <WorkspaceContext value={workspace}>
      <Tooltip.Provider delay={500}>
        {state === 'ready' && <TopBar />}
        <main className="table" ref={host}>
          {state === 'ready' && (
            <>
              <Empty />
              <Rename />
              <Library />
              <Inspector />
              <Hint />
              <Notice />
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
    </WorkspaceContext>
  )
}
