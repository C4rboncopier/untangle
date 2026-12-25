import { canRun, commands } from '../app/commands'
import { cancelProposal } from '../app/untangle'
import type { Workspace } from '../app/workspace'
import { isTyping } from './typing'

export const isMac = (): boolean =>
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

/** A key press in the form commands use, such as `mod+shift+z`. */
export function chordOf(e: KeyboardEvent, mac: boolean): string {
  // With Shift, digits report their symbol, which differs between keyboard layouts.
  const digit = e.shiftKey && /^Digit\d$/.test(e.code ?? '') ? e.code.slice(5) : null
  const key = (digit ?? e.key).toLowerCase()
  const mod = mac ? e.metaKey : e.ctrlKey
  return [mod && 'mod', e.altKey && 'alt', e.shiftKey && 'shift', key].filter(Boolean).join('+')
}

export function showKeys(chord: string, mac: boolean): string {
  const names: Record<string, string> = {
    mod: mac ? '⌘' : 'Ctrl',
    shift: mac ? '⇧' : 'Shift',
    alt: mac ? '⌥' : 'Alt',
    delete: 'Delete',
    enter: 'Enter',
    f2: 'F2',
    arrowleft: '←',
    arrowright: '→',
    arrowup: '↑',
    arrowdown: '↓',
  }
  // `+` separates keys and is also a key.
  const parts = chord === '+' ? ['+'] : chord.split('+')
  return parts.map((p) => names[p] ?? p.toUpperCase()).join(mac ? '' : '+')
}

/** Runs commands from the keyboard. Returns a function that stops listening. */
export function listenForKeys(ws: Workspace): () => void {
  const mac = isMac()
  const down = (e: KeyboardEvent) => {
    if (e.defaultPrevented || isTyping(e.target)) return
    const ui = ws.ui.getState()
    if (ui.dialog || ui.menu) return
    if (e.key === 'Escape') {
      backOut(ws)
      return
    }
    const chord = chordOf(e, mac)
    const found = commands.find((c) => c.keys?.includes(chord))
    if (!found) return
    const plain = !chord.startsWith('mod+')
    // Buttons, lists and links keep their own keys. Only the table gets plain ones.
    const onTable = e.target === document.body || e.target === ws.scene.canvas
    if (plain && !onTable) return
    e.preventDefault()
    if (canRun(ws, found) && !ws.pointer.busy) found.run(ws)
  }
  addEventListener('keydown', down)
  return () => removeEventListener('keydown', down)
}

/** Backs out of one thing at a time: a drag, then tracing, then the selection. */
function backOut(ws: Workspace): void {
  const ui = ws.ui.getState()
  if (ws.pointer.cancel()) return
  if (ui.proposal) cancelProposal(ws)
  else if (ui.library) ws.ui.setState({ library: false })
  else if (ui.trace) ws.ui.setState({ trace: false })
  else ws.select([])
}
