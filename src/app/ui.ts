import { createStore } from 'zustand/vanilla'
import type { End, Id, Point } from '../document/types'
import type { Proposal } from './untangle'

export type Menu =
  /** Right click. `at` is the world position, `target` what was under the pointer. */
  | { kind: 'context'; x: number; y: number; at: Point }
  /** A cable was dropped on the empty table. Choosing a node connects it. */
  | { kind: 'create'; x: number; y: number; at: Point; from: End }

export type Dialog =
  'connect' | 'settings' | 'workspaces' | 'versions' | 'commands' | 'shortcuts' | 'analysis'

export interface UiState {
  selected: ReadonlySet<Id>
  /** Short message beside the pointer, in screen px. */
  hint: { x: number; y: number; text: string } | null
  renaming: Id | null
  menu: Menu | null
  dialog: Dialog | null
  /** The panel on the left, if one is open. */
  side: 'library' | 'outline' | null
  /** Keeps the selection lit and dims the rest. */
  trace: boolean
  /** An automatic layout waiting to be applied or cancelled. */
  proposal: Proposal | null
  notice: { text: string; key: number } | null
}

export function createUi() {
  return createStore<UiState>(() => ({
    selected: new Set(),
    hint: null,
    renaming: null,
    menu: null,
    dialog: null,
    side: null,
    trace: false,
    proposal: null,
    notice: null,
  }))
}

export type UiStore = ReturnType<typeof createUi>
