import { createContext, useContext, useSyncExternalStore } from 'react'
import { useStore } from 'zustand'
import type { UiState } from '../app/ui'
import type { Workspace } from '../app/workspace'
import type { Doc } from '../document/types'
import type { View } from '../render/viewport'
import type { Settings } from '../settings/settings'

export const WorkspaceContext = createContext<Workspace | null>(null)

export function useWorkspace(): Workspace {
  const ws = useContext(WorkspaceContext)
  if (!ws) throw new Error('useWorkspace needs a workspace above it')
  return ws
}

/** Reads from the document. The selector must return the same value for the same document. */
export function useDoc<T>(select: (doc: Doc) => T): T {
  const { store } = useWorkspace()
  return useSyncExternalStore(
    (notify) => store.subscribe(notify),
    () => select(store.doc),
  )
}

export const useUi = <T>(select: (s: UiState) => T): T => useStore(useWorkspace().ui, select)

export const useView = <T>(select: (v: View) => T): T => useStore(useWorkspace().shown, select)

export const useSettings = <T>(select: (s: Settings) => T): T =>
  useStore(useWorkspace().settings, select)
