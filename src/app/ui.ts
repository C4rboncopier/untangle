import { createStore } from 'zustand/vanilla'
import type { End, Id, Point } from '../document/types'

export type Menu =
  /** Right click. `at` is the world position, `target` what was under the pointer. */
  | { kind: 'context'; x: number; y: number; at: Point }
  /** A cable was dropped on the empty table. Choosing a node connects it. */
  | { kind: 'create'; x: number; y: number; at: Point; from: End }

export type Dialog = 'connect' | 'settings' | 'workspaces' | 'commands' | 'shortcuts' | 'analysis'

export interface UiState {
  selected: ReadonlySet<Id>
  /** Short message beside the pointer, in screen px. */
  hint: { x: number; y: number; text: string } | null
  renaming: Id | null
  menu: Menu | null
  dialog: Dialog | null
  library: boolean
  outline: boolean
  /** Keeps the selection lit and dims the rest. */
  trace: boolean
  /** An automatic layout waiting to be applied or cancelled. */
  proposal: Proposal | null
  notice: { text: string; key: number } | null
}

export interface Measures {
  crossings: number
  length: number
}
export interface Proposal {
  state: 'working' | 'ready'
  before: Measures
  after: Measures | null
}

export function createUi() {
  return createStore<UiState>(() => ({
    selected: new Set(),
    hint: null,
    renaming: null,
    menu: null,
    dialog: null,
    library: false,
    outline: false,
    trace: false,
    proposal: null,
    notice: null,
  }))
}

export type UiStore = ReturnType<typeof createUi>
