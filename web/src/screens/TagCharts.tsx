// #34: the tag results as pictures. Shown to Ava only; never sent to Claude.
// With-tag nights use the score's color; other nights use a light neutral, so the two
// differ in lightness as well as hue (themes.md, dataviz rules). Text stays in text colors.
import { COLORS, METRICS, nightsLabel, niceDomain, showOrNone, type Metric, type TagTest } from '../patterns'

const W = 320 // viewBox width; the SVG scales to its box
const PAD = 12
const OTHER = '#d9cdd2'
const TRACK = '#3a3134'
const TEXT = '#f3ecee'
const DIM = '#9a8d92'

const xOf = (v: number, [lo, hi]: [number, number]) => PAD + ((v - lo) / (hi - lo)) * (W - 2 * PAD)

function ticks([lo, hi]: [number, number]): number[] {
  const step = hi - lo > 30 ? 10 : 5
  const out: number[] = []
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) out.push(v)
  return out
}

function Axis({ domain, y }: { domain: [number, number]; y: number }) {
  return (
    <g aria-hidden="true">
      {ticks(domain).map((v) => (
        <text key={v} x={xOf(v, domain)} y={y} fill={DIM} fontSize="12" textAnchor="middle">
          {v}
        </text>
      ))}
    </g>
  )
}

/** Design A: every night as a dot, after the tag and on other nights, with both averages marked. */
export function DotStrip({ tag, metric, test }: { tag: string; metric: Metric; test: TagTest }) {
  const { label, unit } = METRICS.find((m) => m.key === metric)!
  const withValues = test.with.values ?? []
  const otherValues = test.without.values ?? []
  const domain = niceDomain([...withValues, ...otherValues])
  const rows = [
    { name: `After ${tag}`, values: withValues, avg: test.with.avg, color: COLORS[metric], y: 34 },
    { name: 'Other nights', values: otherValues, avg: test.without.avg, color: OTHER, y: 94 },
  ]
  const description =
    `${label}, each night as a dot. After ${tag}: ${nightsLabel(withValues.length)}, average ${showOrNone(test.with.avg, unit)}. ` +
    `Other nights: ${nightsLabel(otherValues.length)}, average ${showOrNone(test.without.avg, unit)}.`
  return (
    <svg className="tag-chart" viewBox={`0 0 ${W} 136`} role="img" aria-label={description}>
      {rows.map((r) => (
        <g key={r.name}>
          <text x={0} y={r.y - 16} fill={TEXT} fontSize="12">
            {r.name} · {nightsLabel(r.values.length)}
          </text>
          <line x1={PAD} x2={W - PAD} y1={r.y} y2={r.y} stroke={TRACK} />
          {r.values.map((v, i) => (
            <circle key={i} cx={xOf(v, domain)} cy={r.y} r={5} fill={r.color} fillOpacity={0.8} stroke="#2a2326" strokeWidth={1.5} />
          ))}
          {r.avg !== null && (
            <g>
              <line x1={xOf(r.avg, domain)} x2={xOf(r.avg, domain)} y1={r.y - 11} y2={r.y + 11} stroke={TEXT} strokeWidth={2} />
              <text x={xOf(r.avg, domain)} y={r.y + 24} fill={TEXT} fontSize="12" textAnchor="middle">
                avg {showOrNone(r.avg, unit)}
              </text>
            </g>
          )}
        </g>
      ))}
      <Axis domain={domain} y={134} />
    </svg>
  )
}

/** Design C: one row per tested tag, its with-tag dot and other-nights dot joined by a line. */
export function TagOverview({ metric, rows }: { metric: Metric; rows: { tag: string; test: TagTest }[] }) {
  const { label, unit } = METRICS.find((m) => m.key === metric)!
  const domain = niceDomain(rows.flatMap((r) => [r.test.with.avg!, r.test.without.avg!]))
  const rowH = 46
  const height = rows.length * rowH + 24
  const description =
    `${label}, nights after each tag vs other nights. ` +
    rows
      .map((r) => `${r.tag}: ${showOrNone(r.test.with.avg, unit)} vs ${showOrNone(r.test.without.avg, unit)} (${r.test.with.nights} vs ${nightsLabel(r.test.without.nights)})`)
      .join('; ') +
    '.'
  return (
    <svg className="tag-chart" viewBox={`0 0 ${W} ${height}`} role="img" aria-label={description}>
      {rows.map((r, i) => {
        const y = i * rowH + 30
        const clear = r.test.result === 'unlikely_chance'
        const a = xOf(r.test.with.avg!, domain)
        const b = xOf(r.test.without.avg!, domain)
        return (
          <g key={r.tag} data-clear={clear ? 'yes' : 'no'}>
            <text x={0} y={y - 14} fill={clear ? TEXT : DIM} fontSize="13" fontWeight={clear ? 500 : 400}>
              {r.tag}
            </text>
            <text x={W} y={y - 14} fill={DIM} fontSize="12" textAnchor="end">
              {r.test.with.nights} vs {nightsLabel(r.test.without.nights)}
            </text>
            <line x1={Math.min(a, b)} x2={Math.max(a, b)} y1={y} y2={y} stroke={clear ? TEXT : TRACK} strokeWidth={2} />
            <circle cx={b} cy={y} r={6} fill={OTHER} fillOpacity={clear ? 1 : 0.45} stroke="#2a2326" strokeWidth={1.5} />
            <circle cx={a} cy={y} r={6} fill={COLORS[metric]} fillOpacity={clear ? 1 : 0.45} stroke="#2a2326" strokeWidth={1.5} />
          </g>
        )
      })}
      <Axis domain={domain} y={height - 2} />
    </svg>
  )
}
