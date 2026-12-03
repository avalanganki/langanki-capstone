import { describe, expect, it } from 'vitest'
import { dropOverlaps, overlaps } from './tags'

describe('overlaps (#26)', () => {
  it.each([
    ['caffeine', ['less caffeine'], true],
    ['late caffeine', ['caffeine'], true],
    ['caffeine', ['caffeine'], true],
    ['late caffeine', ['less caffeine'], false],
    ['late meal', ['late workout'], false],
    ['nap', ['late meal'], false],
    ['stress', [], false],
  ])('%s vs %j is %s', (tag, current, expected) => {
    expect(overlaps(tag, current as string[])).toBe(expected)
  })

  it('drops only the overlapping suggestions, in order', () => {
    // "late caffeine" shares only one word with "less caffeine" and means something else, so it stays.
    expect(dropOverlaps(['caffeine', 'low energy', 'late caffeine', 'nap'], ['less caffeine'])).toEqual([
      'low energy',
      'late caffeine',
      'nap',
    ])
  })
})
