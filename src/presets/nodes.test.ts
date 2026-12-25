import { expect, test } from 'vitest'
import { presets } from './nodes'

test('no two nodes in the library look the same', () => {
  const names = new Map<string, string[]>()
  for (const { name, icon } of presets) names.set(icon, [...(names.get(icon) ?? []), name])
  expect([...names.values()].filter((same) => same.length > 1)).toEqual([])
})
