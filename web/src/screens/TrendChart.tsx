import { useState, type KeyboardEvent, type PointerEvent } from 'react'
import { formatShortDate } from '../dates'
import { showValue } from '../nights'
import { nightsLabel, type Metric, type PatternNight } from '../patterns'

type Series = { key: Metric; label: string; color: string }

const W = 320
const H = 160
const PAD = { left: 30, right: 70, top: 12, bottom: 24 }

/** A line chart over the window: thin lines, gaps for missing nights, a crosshair and tooltip
 *  on hover, tap, or arrow keys (#29). One y-axis only. */
export function TrendChart({
  title,
  series,
  rows,
  domain,
  unit = '',
}: {
  title: string
  series: Series[]
  rows: PatternNight[]
  domain: [number, number]
  unit?: string
}) {
  const [active, setActive] = useState<number | null>(null)
  const n = rows.length
  const [lo, hi] = domain
  const plotW = W - PAD.left - PAD.right
  const plotH = H - PAD.top - PAD.bottom
  const x = (i: number) => PAD.left + (n <= 1 ? plotW / 2 : (i * plotW) / (n - 1))
  const y = (v: number) => PAD.top + (1 - (v - lo) / (hi - lo)) * plotH
  // Round ticks: every 25 on the 0 to 100 scores, every 10 on HRV.
  const step = hi - lo >= 80 ? 25 : 10
  const ticks = Array.from({ length: Math.floor((hi - lo) / step) + 1 }, (_, k) => lo + k * step)

  // A path that breaks at missing values: a gap, never a line through 0.
  const path = (key: Metric) => {
    let d = ''
    let pen = false
    rows.forEach((r, i) => {
      const v = r[key]
      if (v === null || v === undefined) {
        pen = false
        return
      }
      d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)} `
      pen = true
    })
    return d.trim()
  }

  // Direct end labels at each series' last value, nudged apart if they'd collide.
  const ends = series
    .map((s) => {
      const last = [...rows.keys()].reverse().find((i) => rows[i][s.key] !== null)
      return last === undefined ? null : { s, yy: y(rows[last][s.key] as number) }
    })
    .filter((e): e is { s: Series; yy: number } => e !== null)
    .sort((a, b) => a.yy - b.yy)
  for (let i = 1; i < ends.length; i++) if (ends[i].yy - ends[i - 1].yy < 12) ends[i].yy = ends[i - 1].yy + 12

  function pick(event: PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    if (!box.width || n === 0) return
    const px = ((event.clientX - box.left) / box.width) * W
    const i = Math.round(((px - PAD.left) / plotW) * (n - 1))
    setActive(Math.max(0, Math.min(n - 1, i)))
  }

  function keys(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault()
      const step = event.key === 'ArrowRight' ? 1 : -1
      setActive((a) => Math.max(0, Math.min(n - 1, (a ?? (step > 0 ? -1 : n)) + step)))
    } else if (event.key === 'Escape') {
      setActive(null)
    }
  }

  const night = active === null ? null : rows[active]

  return (
    <figure className="chart" aria-label={title}>
      <figcaption className="chart-title">{title}</figcaption>
      {series.length > 1 && (
        <ul className="legend" aria-label="Legend">
          {series.map((s) => (
            <li key={s.key}>
              <span className="swatch" style={{ background: s.color }} aria-hidden="true" />
              {s.label}
            </li>
          ))}
        </ul>
      )}
      <div
        className="chart-plot"
        tabIndex={0}
        role="group"
        aria-label={`${title}. Use the arrow keys to read each night.`}
        onKeyDown={keys}
        onBlur={() => setActive(null)}
      >
        <svg viewBox={`0 0 ${W} ${H}`} onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setActive(null)} aria-hidden="true">
          {ticks.map((t) => (
            <g key={t}>
              <line className="grid" x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} />
              <text className="axis" x={PAD.left - 6} y={y(t) + 3} textAnchor="end">
                {Math.round(t)}
              </text>
            </g>
          ))}
          {n > 0 &&
            [0, Math.floor((n - 1) / 2), n - 1].map((i) => (
              <text key={i} className="axis" x={x(i)} y={H - 6} textAnchor="middle">
                {formatShortDate(rows[i].date)}
              </text>
            ))}
          {night && <line className="crosshair" x1={x(active!)} x2={x(active!)} y1={PAD.top} y2={H - PAD.bottom} />}
          {series.map((s) => (
            <g key={s.key}>
              <path d={path(s.key)} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
              {rows.map((r, i) =>
                r[s.key] === null ? null : (
                  <circle key={i} cx={x(i)} cy={y(r[s.key] as number)} r={active === i ? 5 : 4} fill={s.color} className="dot" />
                ),
              )}
            </g>
          ))}
          {ends.map(({ s, yy }) => (
            <text key={s.key} className="end-label" x={W - PAD.right + 8} y={yy + 4}>
              {s.label}
            </text>
          ))}
        </svg>
      </div>
      {/* The readout sits under the plot, never over it, with its space kept so nothing jumps. */}
      <div className="chart-tip" aria-live="polite">
        {night ? (
          <div role="status">
            <p className="tip-date">Night ending {formatShortDate(night.date)}</p>
            {series.map((s) => (
              <p key={s.key}>
                <span className="swatch" style={{ background: s.color }} aria-hidden="true" />
                {s.label}: {night[s.key] === null ? 'No data' : `${showValue(night[s.key])}${unit}`}
              </p>
            ))}
            <p className="tip-tags">Evening before: {night.tags.length ? night.tags.join(', ') : 'No tags'}</p>
          </div>
        ) : (
          <p className="tip-hint">Tap or hover a night to read it.</p>
        )}
      </div>
      <p className="small">{nightsLabel(rows.filter((r) => series.some((s) => r[s.key] !== null)).length)} with scores.</p>
    </figure>
  )
}
