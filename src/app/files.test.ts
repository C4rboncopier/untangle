import { expect, test } from 'vitest'
import { fileName } from './files'

test('file names are safe everywhere and keep letters of any language', () => {
  expect(fileName('Shop backend', 'json')).toBe('Shop-backend.json')
  expect(fileName('a/b\\c:*?"<>|', 'json')).toBe('a-b-c.json')
  expect(fileName('Büro Netz 2', 'png')).toBe('Büro-Netz-2.png')
  expect(fileName('../..', 'json')).toBe('workspace.json')
})
