import { useEffect, useState } from 'react'
import { ApiError, GENERIC_ERROR, apiGet } from '../api'
import { formatShortDate, formatToday, todayIso } from '../dates'
import { DEMO, FROM_OURA, showValue } from '../nights'
import type { Oura } from '../oura'
import {
  NOTHING_STANDS_OUT,
  findingSentence,
  findingTitle,
  findings,
  luckLine,
  noClearLine,
  notEnoughLine,
  overviewRows,
  type Metric,
  type Tests,
  COLORS,
  CONNECT,
  METRICS,
  NOTE,
  NOT_ENOUGH,
  nightsLabel,
  shown,
  testsCaption,
  type PatternsResponse,
} from '../patterns'
import { NightSky } from './NightSky'
import { DotStrip, TagOverview } from './TagCharts'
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

                <TagSection tests={data.tests} />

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

/** #34: the tag results in pictures and plain words. Clear findings first, then one chart, then two short lines. */
function TagSection({ tests }: { tests: Tests | undefined }) {
  const [metric, setMetric] = useState<Metric>('sleep_score')
  if (!tests) return null
  const found = findings(tests)
  const rows = overviewRows(tests, metric)
  const noClear = noClearLine(tests)
  const notEnough = notEnoughLine(tests)
  return (
    <>
      <section className="pattern-cards" aria-label="What stands out">
        <h2 className="section-title">What stands out</h2>
        {found.length === 0 && <p className="entry-line">{NOTHING_STANDS_OUT}</p>}
        {found.map((f) => (
          <article className="pattern-card" key={`${f.tag}-${f.metric}`} aria-label={findingTitle(f)}>
            <h3 className="pattern-tag">{findingTitle(f)}</h3>
            <p className="entry-line">{findingSentence(f)}</p>
            <DotStrip tag={f.tag} metric={f.metric} test={f.test} />
            <p className="small">{luckLine(f.test.p!)}</p>
          </article>
        ))}
      </section>

      <section className="pattern-cards" aria-label="Each tag">
        <h2 className="section-title">Each tag, night after</h2>
        <div className="chips" role="group" aria-label="Score">
          {METRICS.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              className="chip"
              aria-pressed={metric === key}
              onClick={() => setMetric(key)}
            >
              {label}
            </button>
          ))}
        </div>
        {rows.length > 0 ? (
          <>
            <p className="small chart-legend">
              <span className="swatch" style={{ background: COLORS[metric] }} aria-hidden="true" /> After the tag{' '}
              <span className="swatch other" aria-hidden="true" /> Other nights. Brighter rows stand out.
            </p>
            <TagOverview metric={metric} rows={rows} />
          </>
        ) : (
          <p className="small">No tag has 5 nights with it and 5 without for this score yet.</p>
        )}
        {noClear && <p className="small">{noClear}</p>}
        {notEnough && <p className="small">{notEnough}</p>}
        <details className="how">
          <summary>How this is worked out</summary>
          <p className="small">
            Each tag compares the nights after evenings with that tag to the nights after evenings without it. A tag is
            compared only once it has at least 5 nights each way.
          </p>
          <p className="small">
            &ldquo;1 time in 35&rdquo; means: if the tag made no difference at all, random night-to-night ups and downs would
            make a gap this big about once in 35 tries. Only gaps rarer than 1 time in 20 are shown under &ldquo;What stands
            out&rdquo;, after allowing for checking many tags at once (Welch&rsquo;s t-test, Holm adjustment).
          </p>
          {testsCaption(tests) && <p className="small">{testsCaption(tests)}</p>}
          <p className="small">These are possible patterns, never causes. Other things that happen on the same days can explain a gap.</p>
        </details>
      </section>
    </>
  )
}

