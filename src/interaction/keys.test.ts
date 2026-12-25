import { describe, expect, test } from 'vitest'
import { commands } from '../app/commands'
import { chordOf, showKeys } from './keys'

const press = (key: string, mods: Partial<KeyboardEvent> = {}) =>
  ({
    key,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    altKey: false,
    ...mods,
  }) as KeyboardEvent

describe('keyboard', () => {
  test('reads chords the way commands write them', () => {
    expect(chordOf(press('z', { ctrlKey: true }), false)).toBe('mod+z')
    expect(chordOf(press('Z', { metaKey: true, shiftKey: true }), true)).toBe('mod+shift+z')
    expect(chordOf(press('Delete'), false)).toBe('delete')
    expect(chordOf(press('!', { shiftKey: true, code: 'Digit1' }), false)).toBe('shift+1')
  })

  test('shows keys the way each system writes them', () => {
    expect(showKeys('mod+shift+z', false)).toBe('Ctrl+Shift+Z')
    expect(showKeys('mod+shift+z', true)).toBe('⌘⇧Z')
  })

  test('no two commands share a shortcut', () => {
    const all = commands.flatMap((c) => c.keys ?? [])
    expect(all.length).toBe(new Set(all).size)
  })
})
