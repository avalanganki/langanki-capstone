// The Patterns dashboard (issue #29), as returned by GET /api/patterns. Shown to Ava only;
// never sent to Claude. App code computed every number; this file only words them.
import { formatShortDate } from './dates'
import { showValue } from './nights'

export type Avg = { avg: number | null; nights: number }
export type Metric = 'sleep_score' | 'readiness' | 'avg_hrv'
export type PatternNight = {
  date: string
  sleep_score: number | null
  readiness: number | null
  avg_hrv: number | null
  tags: string[] // from the evening before
}
export type TagCard = {
  tag: string
  nights: number
  other_nights: number
  with: Record<Metric, Avg>
  without: Record<Metric, Avg>
}
export type PatternsResponse =
  | { source: 'none' }
  | {
      source: 'oura' | 'demo'
      days: number
      from: string
      to: string
      nights: PatternNight[]
      averages: Record<Metric, Avg>
      tags: TagCard[]
      too_few: { tag: string; nights: number; other_nights: number }[]
      tests?: Tests // #33
    }

// #33: Welch's t-test per tag and score over every stored night, Holm-adjusted. Computed by the API.
export type TagTest = { with: Avg; without: Avg; p: number | null; result: 'unlikely_chance' | 'could_be_chance' | 'too_few' }
export type Tests = { from: string | null; to: string; nights: number; tags: { tag: string; tests: Record<Metric, TagTest> }[] }

export const METRICS: { key: Metric; label: string; unit: string }[] = [
  { key: 'sleep_score', label: 'Sleep score', unit: '' },
  { key: 'readiness', label: 'Readiness', unit: '' },
  { key: 'avg_hrv', label: 'HRV', unit: ' ms' },
]

// Chart colors, checked with the dataviz validator on the dark card (#2a2326): all checks pass.
export const COLORS: Record<Metric, string> = { sleep_score: '#e24d8b', readiness: '#d28e05', avg_hrv: '#338ced' }

export const NOTE = 'Possible patterns from your own nights, never causes. Not medical advice.'
export const CONNECT = 'Connect your Oura ring to see patterns.'
export const NOT_ENOUGH = 'Not enough nights yet.'

/** "1 night" or "5 nights". */
export function nightsLabel(n: number): string {
  return `${n} ${n === 1 ? 'night' : 'nights'}`
}

/** A value with its unit, or "No data". */
export function shown(avg: Avg, unit = ''): string {
  return avg.avg === null ? 'No data' : `${showValue(avg.avg)}${unit}`
}

/** Fixed-template lines for one tag card. Compares; never says one thing causes another. */
export function cardLines(card: TagCard): string[] {
  return METRICS.map(({ key, label, unit }) => {
    const lead = key === 'sleep_score' ? `Nights after ${card.tag}: ${label.toLowerCase()}` : label
    return (
      `${lead} ${shown(card.with[key], unit)} (${nightsLabel(card.with[key].nights)}). ` +
      `Other nights: ${shown(card.without[key], unit)} (${nightsLabel(card.without[key].nights)}).`
    )
  })
}

/** "Not enough nights yet to compare: nap (2 with, 9 without), caffeine (11 with, 1 without)." */
export function tooFewLine(items: { tag: string; nights: number; other_nights: number }[]): string {
  const parts = items.map((t) => `${t.tag} (${t.nights} with, ${t.other_nights} without)`)
  return `Not enough nights yet to compare: ${parts.join(', ')}.`
}

/** "p < 0.001" or "p = 0.02". */
export function pText(p: number): string {
  return p < 0.001 ? 'p < 0.001' : `p = ${p.toFixed(2)}`
}

/** #33: one fixed-template result line. Never "significant", "proves", or "causes". */
export function testLine(label: string, t: TagTest): string {
  const counts = `${t.with.nights} vs ${nightsLabel(t.without.nights)}`
  if (t.result === 'too_few' || t.p === null) return `${label}: too few nights to test (${counts}).`
  const verdict = t.result === 'unlikely_chance' ? 'unlikely to be chance alone' : 'could be chance'
  return `${label}: ${verdict} (${pText(t.p)}, ${counts}).`
}

/** #33: the result lines for one tag, in METRICS order, or none if the tag wasn't tested. */
export function testLines(tests: Tests | undefined, tag: string): string[] {
  const found = tests?.tags.find((t) => t.tag === tag)
  return found ? METRICS.map(({ key, label }) => testLine(label, found.tests[key])) : []
}

/** #33: what the tests were run on. */
export function testsCaption(tests: Tests | undefined): string {
  if (!tests || tests.nights === 0 || !tests.from) return ''
  return (
    `Tested on all ${nightsLabel(tests.nights)} with an entry the evening before, ` +
    `${formatShortDate(tests.from)} to ${formatShortDate(tests.to)} (Welch's t-test, adjusted for several tags).`
  )
}

