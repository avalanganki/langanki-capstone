import { useState } from 'react'
import { PastEntries } from './PastEntries'
import { Tonight } from './Tonight'

export type Tab = 'tonight' | 'past'

const LABELS: Record<Tab, string> = { tonight: 'Tonight', past: 'Past entries' }

/** The signed-in app: both screens stay mounted, so a half-written check-in survives a tab switch. */
export function Tabs() {
  const [tab, setTab] = useState<Tab>('tonight')
  return (
    <div className="with-tabbar">
      <div hidden={tab !== 'tonight'}>
        <Tonight />
      </div>
      <div hidden={tab !== 'past'}>
        <PastEntries active={tab === 'past'} />
      </div>
      <nav className="tabbar" aria-label="Screens">
        {(Object.keys(LABELS) as Tab[]).map((t) => (
          <button
            key={t}
            type="button"
            className="tabbar-item"
            aria-current={tab === t ? 'page' : undefined}
            onClick={() => setTab(t)}
          >
            {LABELS[t]}
          </button>
        ))}
      </nav>
    </div>
  )
}
