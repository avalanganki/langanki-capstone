import { describe, expect, it } from 'vitest'
import { NOT_CONNECTED, countLine, formatLongDate, isBasePair, nightMessage } from './entries'

describe('entries helpers', () => {
  it('formats dates like Streamlit', () => {
    expect(formatLongDate('2026-01-05')).toBe('Mon, Jan 5, 2026')
  })

  it('counts entries', () => {
    expect(countLine(1)).toBe('1 entry.')
    expect(countLine(3)).toBe('3 entries.')
  })

  it('says why a night has no scores, or nothing when linked', () => {
    expect(nightMessage({ status: 'not_connected' })).toBe(NOT_CONNECTED)
    expect(nightMessage({ status: 'no_ring_data', night_date: '2026-01-06' })).toBe('No ring data for this night.')
    expect(nightMessage({ status: 'not_fetched', night_date: '2026-01-06' })).toBe('Not fetched from Oura yet.')
    expect(
      nightMessage({ status: 'linked', night_date: '2026-01-06', sleep_score: 81, readiness: null, avg_hrv: 52.25 }),
    ).toBeNull()
  })

  it('only base pairs go to Suggest', () => {
    expect(isBasePair({ question: 'q', answer: 'a' })).toBe(true)
    expect(isBasePair({ question: 'q', answer: 'a', kind: 'base', lead_in: null })).toBe(true)
    expect(isBasePair({ question: 'q', answer: 'a', kind: 'score', lead_in: 'Your readiness was low this morning.' })).toBe(false)
    expect(isBasePair({ question: 'q', answer: 'a', lead_in: 'Your readiness was low this morning.' })).toBe(false)
  })
})
