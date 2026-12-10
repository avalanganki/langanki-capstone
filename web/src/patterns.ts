// The Patterns dashboard (issue #29), as returned by GET /api/patterns. Shown to Ava only;
// never sent to Claude. App code computed every number; this file only words them.
import { formatShortDate } from './dates'
import { showValue } from './nights'

export type Avg = { avg: number | null; nights: number; values?: number[] } // values: each night (#34)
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

/** #33: what the tests were run on. */
export function testsCaption(tests: Tests | undefined): string {
  if (!tests || tests.nights === 0 || !tests.from) return ''
  return (
    `Tested on all ${nightsLabel(tests.nights)} with an entry the evening before, ` +
    `${formatShortDate(tests.from)} to ${formatShortDate(tests.to)} (Welch's t-test, adjusted for several tags).`
  )
}

// --- #34: the tag results in pictures and plain words ---

export type Finding = { tag: string; metric: Metric; test: TagTest }

const metricInfo = (metric: Metric) => METRICS.find((m) => m.key === metric)!

/** The clear results ("unlikely to be chance alone" after adjusting for several tags), strongest first. */
export function findings(tests: Tests | undefined): Finding[] {
  const out: Finding[] = []
  for (const t of tests?.tags ?? []) {
    for (const { key } of METRICS) {
      const test = t.tests[key]
      if (test.result === 'unlikely_chance' && test.p !== null) out.push({ tag: t.tag, metric: key, test })
    }
  }
  return out.sort((a, b) => (a.test.p ?? 1) - (b.test.p ?? 1) || a.tag.localeCompare(b.tag))
}

/** A p-value as odds a person can read: "about 1 time in 35", or "less than 1 time in 1,000". */
export function byLuck(p: number): string {
  if (p < 0.001) return 'less than 1 time in 1,000'
  return `about 1 time in ${Math.floor(1 / p).toLocaleString('en-US')}`
}

export function luckLine(p: number): string {
  return `If this tag made no difference, a gap this big would turn up by luck ${byLuck(p)}.`
}

/** "Readiness lower after stress" */
export function findingTitle(f: Finding): string {
  const higher = (f.test.with.avg ?? 0) > (f.test.without.avg ?? 0)
  return `${metricInfo(f.metric).label} ${higher ? 'higher' : 'lower'} after ${f.tag}`
}

/** "On nights after stress, readiness averaged 71, vs 78 on other nights (6 vs 13 nights)." */
export function findingSentence(f: Finding): string {
  const { label, unit } = metricInfo(f.metric)
  return (
    `On nights after ${f.tag}, ${f.metric === 'avg_hrv' ? label : label.toLowerCase()} averaged ${shown(f.test.with, unit)}, ` +
    `vs ${shown(f.test.without, unit)} on other nights (${f.test.with.nights} vs ${nightsLabel(f.test.without.nights)}).`
  )
}

/** "No clear difference yet: workout, reading." Tags tested on some score, clear on none. */
export function noClearLine(tests: Tests | undefined): string {
  const tags = (tests?.tags ?? [])
    .filter((t) => METRICS.some(({ key }) => t.tests[key].result === 'could_be_chance'))
    .filter((t) => METRICS.every(({ key }) => t.tests[key].result !== 'unlikely_chance'))
    .map((t) => t.tag)
  return tags.length ? `No clear difference yet: ${tags.join(', ')}.` : ''
}

/** "Not enough nights to test yet: nap (3 nights with it), caffeine (1 night without it)." Needs 5 each way. */
export function notEnoughLine(tests: Tests | undefined): string {
  const parts = (tests?.tags ?? [])
    .filter((t) => METRICS.every(({ key }) => t.tests[key].result === 'too_few'))
    .map((t) => {
      const withN = Math.max(...METRICS.map(({ key }) => t.tests[key].with.nights))
      const withoutN = Math.max(...METRICS.map(({ key }) => t.tests[key].without.nights))
      // Say which side is short: a tag on almost every night has plenty "with" but too few "without".
      return withN < 5 ? `${t.tag} (${nightsLabel(withN)} with it)` : `${t.tag} (only ${nightsLabel(withoutN)} without it)`
    })
  return parts.length ? `Not enough nights to test yet: ${parts.join(', ')}.` : ''
}

/** The tags tested on one score, biggest gap first: the rows of the overview chart. */
export function overviewRows(tests: Tests | undefined, metric: Metric): { tag: string; test: TagTest }[] {
  return (tests?.tags ?? [])
    .map((t) => ({ tag: t.tag, test: t.tests[metric] }))
    .filter((r) => r.test.result !== 'too_few' && r.test.with.avg !== null && r.test.without.avg !== null)
    .sort((a, b) => Math.abs(b.test.with.avg! - b.test.without.avg!) - Math.abs(a.test.with.avg! - a.test.without.avg!))
}

/** A chart range that fits every value, rounded out to fives. */
export function niceDomain(values: number[]): [number, number] {
  if (values.length === 0) return [0, 100]
  const lo = Math.floor((Math.min(...values) - 2) / 5) * 5
  const hi = Math.ceil((Math.max(...values) + 2) / 5) * 5
  return [lo, hi === lo ? lo + 5 : hi]
}

/** A number with its unit, or "No data" (#34 charts). */
export function showOrNone(v: number | null, unit = ''): string {
  return v === null ? 'No data' : `${showValue(v)}${unit}`
}

export const NOTHING_STANDS_OUT = 'Nothing stands out yet. Patterns get clearer with more nights.'

