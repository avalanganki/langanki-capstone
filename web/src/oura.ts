// Oura settings in the new UI (issue #25). Never logs tokens, the sign-in code, or scores.
import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError, GENERIC_ERROR, apiGet, apiPost } from './api'

export type OuraStatus = { configured: boolean; connected: boolean; last_updated: string | null; demo?: boolean }

export const CALLBACK_PATH = '/oura/callback'
export const CONNECT_PROMPT = 'Connect your Oura ring to see your scores.'
export const NOT_SET_UP = "Oura isn't set up on this server."
export const DEMO_OFF = 'Oura is off in the demo.' // #28
export const NO_NIGHTS_YET = 'No nights from Oura yet.'
export const CONNECTED = 'Connected to Oura.'
export const NOT_CONNECTED = "Oura isn't connected."
export const DISCONNECTED = 'Disconnected from Oura.'
export const CANCELLED = 'Oura connection was cancelled.'
export const UPDATING = 'Updating…'

/** "Last updated Dec 3, 9:14 PM" in the browser's own time zone. */
export function updatedLine(iso: string): string {
  const when = new Date(iso)
  const day = when.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  const time = when.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  return `Last updated ${day}, ${time}`
}

/** "Updated 14 nights from Oura." */
export function refreshedLine(count: number): string {
  return `Updated ${count} ${count === 1 ? 'night' : 'nights'} from Oura.`
}

/** Leaving for Oura's sign-in page. A separate object so tests can replace it. */
export const browser = { go: (url: string) => window.location.assign(url) }

function message(err: unknown): string {
  return err instanceof ApiError ? err.message : GENERIC_ERROR
}

export type Oura = {
  status: OuraStatus | null
  /** Goes up after each connect, refresh, or disconnect, so screens reload their nights. */
  version: number
  note: string
  error: string
  busy: boolean
  refresh: () => Promise<void>
  connect: () => Promise<void>
  disconnect: () => Promise<void>
}

/** Oura status and actions, shared by Tonight and the menu. Also finishes an Oura sign-in on return. */
export function useOura(): Oura {
  const [status, setStatus] = useState<OuraStatus | null>(null)
  const [version, setVersion] = useState(0)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const returned = useRef(false)

  useEffect(() => {
    let active = true
    apiGet<OuraStatus>('/api/oura/status')
      .then((data) => active && setStatus(data))
      .catch((err: unknown) => active && setError(message(err)))
    return () => {
      active = false
    }
  }, [version])

  // Back from Oura at /oura/callback/?code=...&state=... (or ?error=...). Runs once, even in StrictMode.
  useEffect(() => {
    if (returned.current || !window.location.pathname.startsWith(CALLBACK_PATH)) return
    returned.current = true
    const params = new URLSearchParams(window.location.search)
    window.history.replaceState(null, '', '/') // the code never stays in the address bar
    const code = params.get('code')
    const state = params.get('state')
    const finished =
      params.has('error') || !code || !state
        ? Promise.resolve(CANCELLED) // cancelled at Oura: nothing is sent
        : apiPost('/api/oura/callback', { code, state }).then(() => {
            setVersion((v) => v + 1)
            return CONNECTED
          })
    finished.then(setNote).catch((err: unknown) => setError(message(err)))
  }, [])

  const run = useCallback(async (action: () => Promise<string | null>) => {
    setBusy(true)
    setNote('')
    setError('')
    try {
      const done = await action()
      if (done) {
        setNote(done)
        setVersion((v) => v + 1)
      }
    } catch (err) {
      setError(message(err)) // nothing saved is lost
    } finally {
      setBusy(false)
    }
  }, [])

  const refresh = useCallback(
    () =>
      run(async () => {
        const result = await apiPost<{ updated: number }>('/api/oura/refresh', {})
        return refreshedLine(result.updated)
      }),
    [run],
  )

  const connect = useCallback(
    () =>
      run(async () => {
        const { url } = await apiPost<{ url: string }>('/api/oura/connect', {})
        browser.go(url)
        return null
      }),
    [run],
  )

  const disconnect = useCallback(
    () =>
      run(async () => {
        await apiPost('/api/oura/disconnect', {})
        return DISCONNECTED
      }),
    [run],
  )

  return { status, version, note, error, busy, refresh, connect, disconnect }
}
