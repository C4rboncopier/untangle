import { createStore } from 'zustand/vanilla'
import type { ThemeName } from '../render/palette'

export const soundNames = ['seat', 'unplug', 'grab', 'fasten', 'place', 'refuse'] as const
export type SoundName = (typeof soundNames)[number]

/** Preferences of this device. Kept apart from documents, so they never travel with a file. */
export interface Settings {
  theme: 'system' | ThemeName
  highContrast: boolean
  textScale: number
  motion: 'system' | 'full' | 'reduced'
  /** Lines nodes up with their neighbours while dragging. */
  alignNodes: boolean
  /** Whether ports draw in a plug that comes near. */
  magneticPorts: boolean
  sound: boolean
  volume: number
  mutedSounds: SoundName[]
}

export const defaultSettings: Settings = {
  theme: 'system',
  highContrast: false,
  textScale: 1,
  motion: 'system',
  alignNodes: true,
  magneticPorts: true,
  sound: true,
  volume: 0.5,
  mutedSounds: [],
}

const KEY = 'untangle.settings'

/** Reads saved settings, ignoring anything missing or of the wrong kind. */
export function parseSettings(text: string | null): Settings {
  const out: Settings = { ...defaultSettings }
  let saved: unknown
  try {
    saved = JSON.parse(text ?? '{}')
  } catch {
    return out
  }
  if (typeof saved !== 'object' || saved === null) return out
  const s = saved as Record<string, unknown>
  const oneOf = <T extends string>(v: unknown, options: readonly T[], fallback: T): T =>
    options.includes(v as T) ? (v as T) : fallback
  const within = (v: unknown, low: number, high: number, fallback: number) =>
    typeof v === 'number' && v >= low && v <= high ? v : fallback
  out.theme = oneOf(s.theme, ['system', 'dark', 'light'], out.theme)
  out.motion = oneOf(s.motion, ['system', 'full', 'reduced'], out.motion)
  out.textScale = within(s.textScale, 1, 1.4, out.textScale)
  out.volume = within(s.volume, 0, 1, out.volume)
  for (const key of ['highContrast', 'alignNodes', 'magneticPorts', 'sound'] as const) {
    if (typeof s[key] === 'boolean') out[key] = s[key]
  }
  if (Array.isArray(s.mutedSounds)) {
    out.mutedSounds = soundNames.filter((n) => (s.mutedSounds as unknown[]).includes(n))
  }
  return out
}

export function createSettings(storage: Pick<Storage, 'getItem' | 'setItem'>) {
  const store = createStore<Settings>(() => parseSettings(storage.getItem(KEY)))
  store.subscribe((s) => {
    try {
      storage.setItem(KEY, JSON.stringify(s))
    } catch {
      // Storage can be full or blocked. Settings then last until the tab closes.
    }
  })
  return store
}

export type SettingsStore = ReturnType<typeof createSettings>
