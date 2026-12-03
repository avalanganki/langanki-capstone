import { describe, expect, it } from 'vitest'
import { countLine, formatLongDate, isBasePair, nextNightLine } from './entries'

describe('entries helpers', () => {
  it('formats dates like Streamlit', () => {
    expect(formatLongDate('2026-01-05')).toBe('Mon, Jan 5, 2026')
  })

  it('counts entries', () => {
    expect(countLine(1)).toBe('1 entry.')
    expect(countLine(3)).toBe('3 entries.')
  })

  it('words every next-night state like Streamlit', () => {
    expect(nextNightLine({ status: 'not_connected' })).toBe("Connect Oura to see the next night's scores.")
    expect(nextNightLine({ status: 'no_ring_data', night_date: '2026-01-06' })).toBe('No ring data for this night.')
    expect(nextNightLine({ status: 'not_fetched', night_date: '2026-01-06' })).toBe(
      'Not fetched from Oura yet. Use Refresh Oura data.',
    )
    expect(
      nextNightLine({ status: 'linked', night_date: '2026-01-06', sleep_score: 81, readiness: null, avg_hrv: 52.25 }),
    ).toBe('Next night (Jan 6): Sleep score 81 · Readiness No data · HRV 52.3 ms')
    expect(
      nextNightLine({ status: 'linked', night_date: '2026-01-06', sleep_score: 0, readiness: 70, avg_hrv: null }),
    ).toBe('Next night (Jan 6): Sleep score 0 · Readiness 70 · HRV No data')
  })

  it('only base pairs go to Suggest', () => {
    expect(isBasePair({ question: 'q', answer: 'a' })).toBe(true)
    expect(isBasePair({ question: 'q', answer: 'a', kind: 'base', lead_in: null })).toBe(true)
    expect(isBasePair({ question: 'q', answer: 'a', kind: 'score', lead_in: 'Your readiness was low this morning.' })).toBe(false)
    expect(isBasePair({ question: 'q', answer: 'a', lead_in: 'Your readiness was low this morning.' })).toBe(false)
  })
})
