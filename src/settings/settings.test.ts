import { expect, test } from 'vitest'
import { createSettings, defaultSettings, parseSettings } from './settings'

test('settings survive a reload', () => {
  const saved = new Map<string, string>()
  const storage = {
    getItem: (k: string) => saved.get(k) ?? null,
    setItem: (k: string, v: string) => void saved.set(k, v),
  }
  createSettings(storage).setState({ theme: 'light', volume: 0.2, mutedSounds: ['grab'] })
  expect(createSettings(storage).getState()).toMatchObject({
    theme: 'light',
    volume: 0.2,
    mutedSounds: ['grab'],
  })
})

test('damaged settings fall back to the defaults', () => {
  expect(parseSettings('not json')).toEqual(defaultSettings)
  expect(parseSettings('null')).toEqual(defaultSettings)
  expect(parseSettings('{"theme":"neon","volume":9,"textScale":"big","sound":0}')).toEqual(
    defaultSettings,
  )
})
