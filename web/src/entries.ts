// Saved entries as returned by GET /api/entries (issue #24). Shown to Ava only.
// The nights before and after are Oura data: never sent to Claude (Oura API agreement Sec. 4(d)).

export type SavedAnswer = {
  question: string
  answer: string
  kind?: 'base' | 'score' | 'follow_up' // from #22 and #23; older entries have neither
  lead_in?: string | null
}

/** One night linked to an entry. Oura dates a night by the morning it ends. */
export type LinkedNight =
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
  night_before: LinkedNight // dated the same as the entry: the sleep that set up the day
  next_night: LinkedNight // dated the day after: the sleep after the day, used for patterns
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

export const NOT_CONNECTED = 'Connect Oura to see your sleep scores.'
export const NO_RING_DATA = 'No ring data for this night.'
export const NOT_FETCHED = 'Not fetched from Oura yet.'

/** Why a night has no scores, or null when it's linked. */
export function nightMessage(night: LinkedNight): string | null {
  if (night.status === 'not_connected') return NOT_CONNECTED
  if (night.status === 'no_ring_data') return NO_RING_DATA
  if (night.status === 'not_fetched') return NOT_FETCHED
  return null
}

/** Only the 3 base questions go to Suggest tags: never a score question (#22) or its lead-in. */
export function isBasePair(a: SavedAnswer): boolean {
  return (a.kind ?? 'base') === 'base' && !a.lead_in
}

/** A Claude follow-up (#23) may also go to Suggest tags: it was written from the base answers only. */
export function isFollowUp(a: SavedAnswer): boolean {
  return a.kind === 'follow_up' && !a.lead_in
}
