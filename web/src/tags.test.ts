import { describe, expect, it } from 'vitest'
import { dropOverlaps, overlaps, replaceSuggested } from './tags'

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

describe('replaceSuggested (#32)', () => {
  it("drops Claude's earlier tags, keeps typed ones in order, then adds the new suggestions", () => {
    expect(replaceSuggested(['reading', 'a lot of caffeine', 'stress'], ['a lot of caffeine'], ['tea'])).toEqual([
      'reading',
      'stress',
      'tea',
    ])
  })

  it('keeps a Claude tag that comes back, once', () => {
    expect(replaceSuggested(['nap', 'tea'], ['tea'], ['tea', 'calm'])).toEqual(['nap', 'tea', 'calm'])
  })

  it('with no Claude tags, it is a plain merge', () => {
    expect(replaceSuggested(['nap'], [], ['tea'])).toEqual(['nap', 'tea'])
  })
})
