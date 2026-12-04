import { useState } from 'react'
import { useOura } from '../oura'
import { Menu } from './Menu'
import { PastEntries } from './PastEntries'
import { Patterns } from './Patterns'
import { Tonight } from './Tonight'

export type Tab = 'tonight' | 'past' | 'patterns'

const LABELS: Record<Tab, string> = { tonight: 'Tonight', past: 'Past entries', patterns: 'Patterns' }

/** The signed-in app: both screens stay mounted, so a half-written check-in survives a tab switch. */
export function Tabs() {
  const [tab, setTab] = useState<Tab>('tonight')
  const [saved, setSaved] = useState('')
  const oura = useOura()

  // After a save on Tonight, go straight to Patterns (#29, Ava 2026-12-03).
  function onSaved(message: string) {
    setSaved(message)
    setTab('patterns')
  }

  function open(t: Tab) {
    setSaved('')
    setTab(t)
  }
  return (
    <div className="with-tabbar">
      <Menu oura={oura} />
      <div hidden={tab !== 'tonight'}>
        <Tonight oura={oura} onSaved={onSaved} />
      </div>
      <div hidden={tab !== 'past'}>
        <PastEntries active={tab === 'past'} version={oura.version} />
      </div>
      <div hidden={tab !== 'patterns'}>
        <Patterns active={tab === 'patterns'} version={oura.version} saved={saved} oura={oura} />
      </div>
      <nav className="tabbar" aria-label="Screens">
        {(Object.keys(LABELS) as Tab[]).map((t) => (
          <button
            key={t}
            type="button"
            className="tabbar-item"
            aria-current={tab === t ? 'page' : undefined}
            onClick={() => open(t)}
          >
            {LABELS[t]}
          </button>
        ))}
      </nav>
    </div>
  )
}
