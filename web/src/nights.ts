// Nights as returned by GET /api/nights. Shown to Ava only; never sent to Claude.

export type Night = {
  date: string
  sleep_score: number | null
  readiness: number | null
  avg_hrv: number | null
}

// 'none' (#25): not connected, or connected with nothing stored yet. The new UI never gets sample data.
// 'demo' (#28): made-up nights on the patterns-demo copy.
export type NightsResponse = { source: 'oura' | 'sample' | 'none' | 'demo'; nights: Night[]; counted: number }

export const NO_DATA = 'No data'
export const FROM_OURA = 'From your Oura ring.'
export const SAMPLE = 'Sample data. Not real Oura data.'
export const DEMO = 'Demo data. Not real Oura data.'

/** Like nights.show_value: a missing value reads "No data", never 0; floats keep one decimal. */
export function showValue(value: number | null): string {
  if (value === null || value === undefined) return NO_DATA
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 10) / 10)
}
