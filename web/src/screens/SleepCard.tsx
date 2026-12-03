import { formatShortDate } from '../dates'
import { NOT_CONNECTED, nightMessage, type LinkedNight } from '../entries'
import { Plain, Ring } from './Scores'

/** One night: a title with the morning it ended, then rings, or why there are no scores. */
function NightRow({ title, night }: { title: string; night: LinkedNight }) {
  const woke = night.status === 'not_connected' ? '' : `woke up ${formatShortDate(night.night_date)}`
  const message = nightMessage(night)
  return (
    <div className="sleep-row" role="group" aria-label={woke ? `${title}, ${woke}` : title}>
      <p className="sleep-title">
        {title}
        {woke && <span className="sleep-date"> · {woke}</span>}
      </p>
      {night.status === 'linked' ? (
        <div className="rings-card sleep-rings">
          <Ring label="Readiness" value={night.readiness} />
          <Ring label="Sleep" value={night.sleep_score} />
          <Plain label="HRV (ms)" value={night.avg_hrv} />
        </div>
      ) : (
        <p className="sleep-message">{message}</p>
      )}
    </div>
  )
}

/** The sleep around one entry (#24): the night before the day, and that night. Shown to Ava only. */
export function SleepCard({ before, after }: { before: LinkedNight; after: LinkedNight }) {
  return (
    <section className="sleep-card" aria-label="Sleep">
      {before.status === 'not_connected' && after.status === 'not_connected' ? (
        <p className="sleep-message">{NOT_CONNECTED}</p>
      ) : (
        <>
          <NightRow title="Night before" night={before} />
          <NightRow title="That night" night={after} />
        </>
      )}
    </section>
  )
}
