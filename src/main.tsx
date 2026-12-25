// First, so that Pixi never builds code from text, which the content policy forbids.
import 'pixi.js/unsafe-eval'
import '@fontsource-variable/archivo/wdth.css'
import './ui/ui.css'
import { createRoot } from 'react-dom/client'
import { Session } from './app/session'
import { Workspace } from './app/workspace'
import { createPlayer } from './audio/player'
import { createDoc } from './document/ops'
import { createSettings } from './settings/settings'
import { openLibrary } from './storage/library'
import { App } from './ui/App'

const LAST = 'untangle.last'

/** Private windows and strict settings can make even reading storage throw. */
function safeStorage(): Pick<Storage, 'getItem' | 'setItem'> {
  try {
    localStorage.getItem(LAST)
    return localStorage
  } catch {
    return { getItem: () => null, setItem: () => {} }
  }
}

async function start(): Promise<void> {
  const storage = safeStorage()
  const settings = createSettings(storage)
  const workspace = new Workspace(createDoc('Untitled'), settings)
  const library = await openLibrary()
  const session = new Session(workspace.store, library, {
    view: () => workspace.shown.getState(),
    notify: (text) => workspace.notify(text),
    remember: (id) => {
      try {
        storage.setItem(LAST, id)
      } catch {
        // Only decides which workspace opens next time.
      }
      if (library.lasting) navigator.storage?.persist?.().catch(() => {})
    },
  })
  workspace.session = session
  workspace.sound = createPlayer(settings)

  const known = await library.list()
  const last = known.find((s) => s.id === storage.getItem(LAST)) ?? known[0]
  if (last) await session.open(last.id)

  // Lets tests and the console look inside. A script on the page could reach all of it anyway.
  Object.assign(window, { untangle: workspace })
  createRoot(document.querySelector('#root')!).render(<App workspace={workspace} />)
}

start()
