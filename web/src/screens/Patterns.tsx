import { useEffect, useState } from 'react'
import { ApiError, GENERIC_ERROR, apiGet } from '../api'
import { formatShortDate, formatToday, todayIso } from '../dates'
import { DEMO, FROM_OURA, showValue } from '../nights'
import type { Oura } from '../oura'
import {
  COLORS,
  CONNECT,
  METRICS,
  NOTE,
  NOT_ENOUGH,
  cardLines,
  nightsLabel,
  shown,
  testLines,
  testsCaption,
  tooFewLine,
  type PatternsResponse,
} from '../patterns'
import { NightSky } from './NightSky'
import { TrendChart } from './TrendChart'

type Load = { state: 'loading' } | { state: 'ok'; data: PatternsResponse } | { state: 'error'; message: string }

/** The Patterns tab (#29): the last 14 nights, with the tags from the evening before each. */
export function Patterns({ active, version, saved, oura }: { active: boolean; version: number; saved: string; oura: Oura }) {
  const [load, setLoad] = useState<Load>({ state: 'loading' })

  // Reload each time the tab opens (after a save, too) and after any Oura action.
  useEffect(() => {
    if (!active) return
    let on = true
    // The browser's own date: the live server runs on UTC, already tomorrow on a US evening (#30).
    apiGet<PatternsResponse>(`/api/patterns?to=${todayIso()}`)
      .then((data) => on && setLoad({ state: 'ok', data }))
      .catch((err: unknown) => on && setLoad({ state: 'error', message: err instanceof ApiError ? err.message : GENERIC_ERROR }))
    return () => {
      on = false
    }
  }, [active, version])

  const data = load.state === 'ok' ? load.data : null

  return (
    <>
      <NightSky date={formatToday()} title="Patterns" />
      <main className="content">
        {saved && (
          <p className="note fade-in" role="status">
            {saved}
          </p>
        )}
        {load.state === 'error' && (
          <p className="error" role="alert">
            {load.message}
          </p>
        )}

        {data?.source === 'none' && (
          <section className="oura-bar" aria-label="Oura">
            <p className="entry-line">{CONNECT}</p>
            {oura.status?.configured && (
              <button className="button" type="button" onClick={oura.connect} disabled={oura.busy}>
                Connect Oura
              </button>
            )}
          </section>
        )}

        {data && data.source !== 'none' && (
          <>
            <p className="small">
              Last {data.days} nights, {formatShortDate(data.from)} to {formatShortDate(data.to)}.{' '}
              {data.source === 'demo' ? DEMO : FROM_OURA}
            </p>

            {data.averages.sleep_score.nights + data.averages.readiness.nights < 2 &&
            data.nights.filter((r) => r.sleep_score !== null || r.readiness !== null).length < 2 ? (
              <p className="entry-line">{NOT_ENOUGH}</p>
            ) : (
              <>
                <section className="tiles" aria-label="Averages">
                  {METRICS.map(({ key, label, unit }) => (
                    <div className="tile" key={key} role="group" aria-label={`Average ${label.toLowerCase()}`}>
                      <span className="tile-value">{shown(data.averages[key], unit)}</span>
                      <span className="tile-label">{label}</span>
                      <span className="small">{nightsLabel(data.averages[key].nights)}</span>
                    </div>
                  ))}
                </section>

                <TrendChart
                  title="Sleep score and readiness"
                  series={[
                    { key: 'sleep_score', label: 'Sleep score', color: COLORS.sleep_score },
                    { key: 'readiness', label: 'Readiness', color: COLORS.readiness },
                  ]}
                  rows={data.nights}
                  domain={[0, 100]}
                />
                <TrendChart
                  title="HRV (ms)"
                  series={[{ key: 'avg_hrv', label: 'HRV', color: COLORS.avg_hrv }]}
                  rows={data.nights}
                  domain={hrvDomain(data.nights.map((r) => r.avg_hrv))}
                  unit=" ms"
                />

                <section className="pattern-cards" aria-label="Tags">
                  <h2 className="section-title">Tags and the night after</h2>
                  {data.tags.length === 0 && <p className="small">{NOT_ENOUGH}</p>}
                  {data.tags.map((card) => (
                    <article className="pattern-card" key={card.tag} aria-label={card.tag}>
                      <h3 className="pattern-tag">{card.tag}</h3>
                      {cardLines(card).map((line) => (
                        <p className="entry-line" key={line}>
                          {line}
                        </p>
                      ))}
                      {testLines(data.tests, card.tag).map((line) => (
                        <p className="small test-line" key={line}>
                          {line}
                        </p>
                      ))}
                    </article>
                  ))}
                  {data.too_few.length > 0 && <p className="small">{tooFewLine(data.too_few)}</p>}
                  {testsCaption(data.tests) && <p className="small">{testsCaption(data.tests)}</p>}
                </section>

                <section aria-label="Night by night">
                  <h2 className="section-title">Night by night</h2>
                  <div className="table-wrap">
                    <table className="nights-table">
                      <thead>
                        <tr>
                          <th scope="col">Night ending</th>
                          <th scope="col">Sleep</th>
                          <th scope="col">Readiness</th>
                          <th scope="col">HRV (ms)</th>
                          <th scope="col">Evening before</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[...data.nights].reverse().map((r) => (
                          <tr key={r.date}>
                            <th scope="row">{formatShortDate(r.date)}</th>
                            <td>{showValue(r.sleep_score)}</td>
                            <td>{showValue(r.readiness)}</td>
                            <td>{showValue(r.avg_hrv)}</td>
                            <td>{r.tags.length ? r.tags.join(', ') : 'No tags'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </>
            )}
            <p className="small">{NOTE}</p>
          </>
        )}
      </main>
    </>
  )
}

/** HRV has no natural maximum: round the window's range out to tens, with room above and below. */
function hrvDomain(values: (number | null)[]): [number, number] {
  const kept = values.filter((v): v is number => v !== null)
  if (kept.length === 0) return [0, 100]
  const lo = Math.max(0, Math.floor((Math.min(...kept) - 5) / 10) * 10)
  const hi = Math.ceil((Math.max(...kept) + 5) / 10) * 10
  return [lo, hi === lo ? lo + 10 : hi]
}
