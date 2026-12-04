import { useEffect, useRef, useState } from 'react'
import { CONNECTED, DEMO_OFF, NOT_CONNECTED, NOT_SET_UP, updatedLine, type Oura } from '../oura'
import { supabase } from '../supabase'

/** The ☰ menu (#25): Oura refresh, connect or disconnect, and sign out, from either tab. */
export function Menu({ oura }: { oura: Oura }) {
  const [open, setOpen] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const { status } = oura

  function close() {
    setOpen(false)
    setConfirming(false)
    button.current?.focus()
  }

  useEffect(() => {
    if (!open) return
    panel.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  async function disconnect() {
    await oura.disconnect()
    setConfirming(false)
  }

  return (
    <>
      <button
        ref={button}
        className="menu-button"
        type="button"
        aria-label="Menu"
        aria-expanded={open}
        aria-controls="settings-panel"
        onClick={() => setOpen(true)}
      >
        <span aria-hidden="true">☰</span>
      </button>
      {open && (
        <>
          <div className="menu-overlay" onClick={close} aria-hidden="true" />
          <div
            ref={panel}
            id="settings-panel"
            className="menu-panel fade-in"
            role="dialog"
            aria-modal="true"
            aria-label="Settings"
            tabIndex={-1}
          >
            <h2 className="menu-title">Settings</h2>
            <section className="menu-section" aria-label="Oura">
              <p className="tags-label">Oura</p>
              {status?.demo && <p className="small">{DEMO_OFF}</p>}
              {status && !status.demo && !status.configured && <p className="small">{NOT_SET_UP}</p>}
              {status?.configured && (
                <>
                  <p className="entry-line">{status.connected ? CONNECTED : NOT_CONNECTED}</p>
                  {status.connected && status.last_updated && <p className="small">{updatedLine(status.last_updated)}</p>}
                  {status.connected ? (
                    <>
                      <button className="button" type="button" onClick={oura.refresh} disabled={oura.busy}>
                        Refresh Oura data
                      </button>
                      {confirming ? (
                        <div className="confirm">
                          <p className="entry-line">Disconnect Oura? Your saved nights stay.</p>
                          <div className="row">
                            <button className="button" type="button" onClick={disconnect} disabled={oura.busy}>
                              Yes, disconnect
                            </button>
                            <button className="button quiet" type="button" onClick={() => setConfirming(false)}>
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button className="button quiet" type="button" onClick={() => setConfirming(true)}>
                          Disconnect
                        </button>
                      )}
                    </>
                  ) : (
                    <button className="button" type="button" onClick={oura.connect} disabled={oura.busy}>
                      Connect Oura
                    </button>
                  )}
                </>
              )}
              {oura.note && (
                <p className="note" role="status">
                  {oura.note}
                </p>
              )}
              {oura.error && (
                <p className="error" role="alert">
                  {oura.error}
                </p>
              )}
            </section>
            <button className="button quiet" type="button" onClick={() => supabase.auth.signOut()}>
              Sign out
            </button>
            <button className="button quiet" type="button" onClick={close}>
              Close
            </button>
          </div>
        </>
      )}
    </>
  )
}
