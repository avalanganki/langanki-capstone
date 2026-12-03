// Saved entries as returned by GET /api/entries (issue #24). Shown to Ava only.
// Next-night scores are Oura data: never sent to Claude (Oura API agreement Sec. 4(d)).
import { formatShortDate } from './dates'
import { showValue } from './nights'

export type SavedAnswer = {
  question: string
  answer: string
  kind?: 'base' | 'score' // from #22; older entries have neither
  lead_in?: string | null
}

export type NextNight =
  | { status: 'linked'; night_date: string; sleep_score: number | null; readiness: number | null; avg_hrv: number | null }
  | { status: 'no_ring_data' | 'not_fetched'; night_date: string }
  | { status: 'not_connected' }

export type Entry = {
  id: number
  entry_date: string
  answers: SavedAnswer[]
  tags: string[]
  suggested_tags: string[]
  tag_sources: { tag: string; source: 'suggested' | 'typed' }[]
  next_night: NextNight
}

/** "2026-01-05" as "Mon, Jan 5, 2026", like Streamlit's format_date. No time-zone shift. */
export function formatLongDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

/** "1 entry." or "N entries." */
export function countLine(n: number): string {
  return `${n} ${n === 1 ? 'entry' : 'entries'}.`
}

/** "Tags: stress, low energy (suggested)", or "Tags: No tags". */
export function tagsLine(entry: Entry): string {
  const shown = entry.tag_sources.map((t) => (t.source === 'suggested' ? `${t.tag} (suggested)` : t.tag))
  return `Tags: ${shown.length ? shown.join(', ') : 'No tags'}`
}

/** The same wording as Streamlit's next_night_line. A missing value reads "No data", never 0. */
export function nextNightLine(next: NextNight): string {
  switch (next.status) {
    case 'not_connected':
      return "Connect Oura to see the next night's scores."
    case 'no_ring_data':
      return 'No ring data for this night.'
    case 'not_fetched':
      return 'Not fetched from Oura yet. Use Refresh Oura data.'
    case 'linked': {
      const hrv = showValue(next.avg_hrv) + (next.avg_hrv === null ? '' : ' ms')
      return (
        `Next night (${formatShortDate(next.night_date)}): Sleep score ${showValue(next.sleep_score)}` +
        ` · Readiness ${showValue(next.readiness)} · HRV ${hrv}`
      )
    }
  }
}

/** Only the 3 base questions go to Suggest tags: never a score question (#22) or its lead-in. */
export function isBasePair(a: SavedAnswer): boolean {
  return (a.kind ?? 'base') === 'base' && !a.lead_in
}
