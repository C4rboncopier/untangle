import { expect, test } from 'vitest'
import { describeProposal } from './untangle'

const say = (b: [number, number], a: [number, number]) =>
  describeProposal({
    state: 'ready',
    scope: 5,
    before: { crossings: b[0], length: b[1] },
    after: { crossings: a[0], length: a[1] },
  })

test('says what a layout would change', () => {
  expect(say([14, 1000], [3, 780])).toEqual({
    text: '14 crossings now, 3 after, 22% less cable.',
    better: true,
  })
  expect(say([1, 1000], [0, 1100]).text).toBe('1 crossing now, 0 after, 10% more cable.')
})

test('admits when a layout is no better', () => {
  expect(say([2, 1000], [4, 900])).toEqual({
    text: '2 crossings now, 4 after, 10% less cable.',
    better: false,
  })
  expect(say([0, 1000], [0, 1200])).toEqual({
    text: 'No crossings, as before, 20% more cable.',
    better: false,
  })
  expect(say([3, 1000], [3, 1000])).toEqual({
    text: 'Still 3 crossings, the same length of cable.',
    better: false,
  })
})
