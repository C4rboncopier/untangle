import '@fontsource-variable/archivo/wdth.css'
import './ui/ui.css'
import { createRoot } from 'react-dom/client'
import { Workspace } from './app/workspace'
import { createDoc } from './document/ops'
import { createSettings } from './settings/settings'
import { App } from './ui/App'

const settings = createSettings(localStorage)
const workspace = new Workspace(createDoc('Untitled'), settings)

// Lets tests and the console look inside. It exposes nothing a page script couldn't reach anyway.
Object.assign(window, { untangle: workspace })

createRoot(document.querySelector('#root')!).render(<App workspace={workspace} />)
