import { CONNECT_PROMPT, DEMO_OFF, NOT_SET_UP, UPDATING, updatedLine, type Oura } from '../oura'

/** Under Tonight's scores (#25): last updated and Refresh, or Connect, or why Oura is off. */
export function OuraBar({ oura, hasNights }: { oura: Oura; hasNights: boolean }) {
  const { status } = oura
  return (
    <section className="oura-bar" aria-label="Oura">
      {status?.demo && <p className="small">{DEMO_OFF}</p>}
      {status && !status.demo && !status.configured && <p className="small">{NOT_SET_UP}</p>}
      {status?.configured && !status.demo && !status.connected && (
        <>
          <p className="entry-line">{CONNECT_PROMPT}</p>
          <button className="button" type="button" onClick={oura.connect} disabled={oura.busy}>
            Connect Oura
          </button>
        </>
      )}
      {status?.connected && !status.demo && (
        <>
          {!hasNights && <p className="entry-line">No nights from Oura yet.</p>}
          <div className="row oura-row">
            <p className="small">{status.last_updated ? updatedLine(status.last_updated) : 'Not updated yet.'}</p>
            <button className="button quiet" type="button" onClick={oura.refresh} disabled={oura.busy}>
              Refresh
            </button>
          </div>
        </>
      )}
      {oura.busy && <p className="small">{UPDATING}</p>}
      {oura.note && (
        <p className="note fade-in" role="status">
          {oura.note}
        </p>
      )}
      {oura.error && (
        <p className="error" role="alert">
          {oura.error}
        </p>
      )}
    </section>
  )
}
