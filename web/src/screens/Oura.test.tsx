import { StrictMode } from 'react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NIGHTS, OURA_CONNECTED, QUESTIONS, fakeApi, sentBody } from '../test/fakeApi'
import { auth, fakeSession, resetSupabase } from '../test/supabaseMock'

vi.mock('../supabase', () => import('../test/supabaseMock'))

const { Tabs } = await import('./Tabs')
const oura = await import('../oura')

const [Q1] = QUESTIONS
const CODE = 'sign-in-code-SECRET' // synthetic
const NOT_CONNECTED = { configured: true, connected: false, last_updated: null }
const NOT_CONFIGURED = { configured: false, connected: false, last_updated: null }
const NONE = { source: 'none', nights: [], counted: 0 }
const NEWER_NIGHTS = { ...NIGHTS, nights: [...NIGHTS.nights, { date: '2000-01-03', sleep_score: 88, readiness: 77, avg_hrv: 61 }] }

function ouraBar() {
  return screen.getByRole('region', { name: 'Oura' })
}

async function openMenu() {
  await userEvent.click(screen.getByRole('button', { name: 'Menu' }))
  return screen.getByRole('dialog', { name: 'Settings' })
}

function calls(fetchMock: ReturnType<typeof fakeApi>, method: string, path: string) {
  return fetchMock.mock.calls.filter(([p, init]) => p.split('?')[0] === path && (init?.method ?? 'GET') === method)
}

describe('Oura settings (#25)', () => {
  beforeEach(() => {
    resetSupabase(fakeSession)
    window.history.replaceState(null, '', '/')
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  describe('on Tonight', () => {
    it('connected: shows when it was last updated and a Refresh button', async () => {
      fakeApi()
      render(<Tabs />)
      const expected = oura.updatedLine(OURA_CONNECTED.last_updated)
      expect(await within(await screen.findByRole('region', { name: 'Oura' })).findByText(expected)).toBeInTheDocument()
      expect(expected).toMatch(/^Last updated Jan 3, \d{1,2}:\d{2} (AM|PM)$/)
      expect(within(ouraBar()).getByRole('button', { name: 'Refresh' })).toBeInTheDocument()
    })

    it('Refresh updates the nights, says how many, and reloads the scores', async () => {
      let nights = NIGHTS
      const fetchMock = fakeApi({
        'GET /api/nights': () => ({ status: 200, body: nights }),
        'POST /api/oura/refresh': () => {
          nights = NEWER_NIGHTS
          return { status: 200, body: { updated: 14, last_updated: '2000-01-04T02:00:00Z' } }
        },
      })
      render(<Tabs />)
      expect(await screen.findByRole('group', { name: 'Sleep: 81' })).toBeInTheDocument()
      await userEvent.click(within(ouraBar()).getByRole('button', { name: 'Refresh' }))
      expect(await screen.findByText('Updated 14 nights from Oura.')).toBeInTheDocument()
      expect(await screen.findByRole('group', { name: 'Sleep: 88' })).toBeInTheDocument()
      expect(calls(fetchMock, 'GET', '/api/nights').length).toBe(2)
      expect(calls(fetchMock, 'GET', '/api/questions').length).toBe(2) // today's score question can change too
    })

    it('a refresh error shows the plain message and keeps the check-in', async () => {
      fakeApi({ 'POST /api/oura/refresh': { status: 503, body: { detail: 'Oura is busy. Try again in a few minutes.' } } })
      render(<Tabs />)
      await userEvent.type(await screen.findByLabelText(Q1), 'Fine')
      await userEvent.click(await within(ouraBar()).findByRole('button', { name: 'Refresh' }))
      expect(await screen.findByText('Oura is busy. Try again in a few minutes.')).toBeInTheDocument()
      expect(screen.getByLabelText(Q1)).toHaveValue('Fine')
    })

    it('not connected: asks to connect, shows no sample data, and still asks the questions', async () => {
      fakeApi({ 'GET /api/oura/status': { status: 200, body: NOT_CONNECTED }, 'GET /api/nights': { status: 200, body: NONE } })
      render(<Tabs />)
      expect(await screen.findByText(oura.CONNECT_PROMPT)).toBeInTheDocument()
      expect(within(ouraBar()).getByRole('button', { name: 'Connect Oura' })).toBeInTheDocument()
      expect(screen.queryByRole('region', { name: "Last night's scores" })).not.toBeInTheDocument()
      expect(screen.queryByText(/Sample data/)).not.toBeInTheDocument()
      expect(screen.getByLabelText(Q1)).toBeInTheDocument()
    })

    it('connected with nothing stored yet says so', async () => {
      fakeApi({ 'GET /api/oura/status': { status: 200, body: { ...OURA_CONNECTED, last_updated: null } }, 'GET /api/nights': { status: 200, body: NONE } })
      render(<Tabs />)
      expect(await screen.findByText(oura.NO_NIGHTS_YET)).toBeInTheDocument()
      expect(screen.getByText('Not updated yet.')).toBeInTheDocument()
    })

    it('not configured: says Oura is not set up, with no buttons', async () => {
      fakeApi({ 'GET /api/oura/status': { status: 200, body: NOT_CONFIGURED }, 'GET /api/nights': { status: 200, body: NONE } })
      render(<Tabs />)
      expect(await within(await screen.findByRole('region', { name: 'Oura' })).findByText(oura.NOT_SET_UP)).toBeInTheDocument()
      expect(within(ouraBar()).queryByRole('button')).not.toBeInTheDocument()
    })

    it('Connect Oura sends the browser to the URL the API gives', async () => {
      const go = vi.spyOn(oura.browser, 'go').mockImplementation(() => {})
      fakeApi({
        'GET /api/oura/status': { status: 200, body: NOT_CONNECTED },
        'GET /api/nights': { status: 200, body: NONE },
        'POST /api/oura/connect': { status: 200, body: { url: 'https://cloud.ouraring.com/oauth/authorize?state=x' } },
      })
      render(<Tabs />)
      await userEvent.click(await screen.findByRole('button', { name: 'Connect Oura' }))
      expect(go).toHaveBeenCalledWith('https://cloud.ouraring.com/oauth/authorize?state=x')
    })
  })

  describe('demo copy (#28)', () => {
    const DEMO_STATUS = { configured: false, connected: true, last_updated: '2000-01-03T14:14:00Z', demo: true }

    it('labels the scores as demo data and turns the Oura buttons off, on Tonight and in the menu', async () => {
      fakeApi({
        'GET /api/oura/status': { status: 200, body: DEMO_STATUS },
        'GET /api/nights': { status: 200, body: { ...NIGHTS, source: 'demo' } },
      })
      render(<Tabs />)
      expect(await screen.findByText('Last night, Jan 2. Demo data. Not real Oura data.')).toBeInTheDocument()
      expect(screen.queryByText(/From your Oura ring/)).not.toBeInTheDocument()
      expect(await within(ouraBar()).findByText(oura.DEMO_OFF)).toBeInTheDocument()
      expect(within(ouraBar()).queryByRole('button')).not.toBeInTheDocument()
      expect(within(ouraBar()).queryByText(oura.NOT_SET_UP)).not.toBeInTheDocument()
      const dialog = await openMenu()
      expect(within(dialog).getByText(oura.DEMO_OFF)).toBeInTheDocument()
      for (const name of ['Refresh Oura data', 'Connect Oura', 'Disconnect']) {
        expect(within(dialog).queryByRole('button', { name })).not.toBeInTheDocument()
      }
      expect(within(dialog).getByRole('button', { name: 'Sign out' })).toBeInTheDocument()
    })
  })

  describe('menu', () => {
    it('opens from either tab, and closes with Close or Escape, returning focus', async () => {
      fakeApi()
      render(<Tabs />)
      await screen.findByLabelText(Q1)
      let dialog = await openMenu()
      expect(within(dialog).getByText(oura.CONNECTED)).toBeInTheDocument()
      expect(within(dialog).getByRole('button', { name: 'Refresh Oura data' })).toBeInTheDocument()
      expect(within(dialog).getByRole('button', { name: 'Disconnect' })).toBeInTheDocument()
      expect(within(dialog).getByRole('button', { name: 'Sign out' })).toBeInTheDocument()
      await userEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Menu' })).toHaveFocus()

      await userEvent.click(screen.getByRole('button', { name: 'Past entries' }))
      dialog = await openMenu()
      expect(dialog).toBeInTheDocument()
      await userEvent.keyboard('{Escape}')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Menu' })).toHaveFocus()
    })

    it('not connected: offers Connect Oura instead of Disconnect', async () => {
      fakeApi({ 'GET /api/oura/status': { status: 200, body: NOT_CONNECTED }, 'GET /api/nights': { status: 200, body: NONE } })
      render(<Tabs />)
      await screen.findByText(oura.CONNECT_PROMPT)
      const dialog = await openMenu()
      expect(within(dialog).getByText("Oura isn't connected.")).toBeInTheDocument()
      expect(within(dialog).getByRole('button', { name: 'Connect Oura' })).toBeInTheDocument()
      expect(within(dialog).queryByRole('button', { name: 'Disconnect' })).not.toBeInTheDocument()
    })

    it('Disconnect asks first, and Cancel keeps the connection', async () => {
      const fetchMock = fakeApi()
      render(<Tabs />)
      await screen.findByLabelText(Q1)
      const dialog = await openMenu()
      await userEvent.click(within(dialog).getByRole('button', { name: 'Disconnect' }))
      expect(within(dialog).getByText('Disconnect Oura? Your saved nights stay.')).toBeInTheDocument()
      await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
      expect(calls(fetchMock, 'POST', '/api/oura/disconnect')).toHaveLength(0)
      expect(within(dialog).getByRole('button', { name: 'Disconnect' })).toBeInTheDocument()
    })

    it('Yes, disconnect disconnects, says so, and the screens reload', async () => {
      let status = OURA_CONNECTED as object
      const fetchMock = fakeApi({
        'GET /api/oura/status': () => ({ status: 200, body: status }),
        'POST /api/oura/disconnect': () => {
          status = NOT_CONNECTED
          return { status: 204 }
        },
      })
      render(<Tabs />)
      await screen.findByLabelText(Q1)
      const dialog = await openMenu()
      await userEvent.click(within(dialog).getByRole('button', { name: 'Disconnect' }))
      await userEvent.click(within(dialog).getByRole('button', { name: 'Yes, disconnect' }))
      expect(await within(dialog).findByText(oura.DISCONNECTED)).toBeInTheDocument()
      expect(await within(dialog).findByRole('button', { name: 'Connect Oura' })).toBeInTheDocument()
      expect(calls(fetchMock, 'GET', '/api/nights').length).toBe(2)
    })

    it('Sign out signs out', async () => {
      fakeApi()
      render(<Tabs />)
      const dialog = await openMenu()
      await userEvent.click(within(dialog).getByRole('button', { name: 'Sign out' }))
      expect(auth.signOut).toHaveBeenCalled()
    })
  })

  describe('back from Oura', () => {
    it('posts the code and state, clears the address bar, and says Connected', async () => {
      window.history.replaceState(null, '', `/oura/callback/?code=${CODE}&state=good-state`)
      const fetchMock = fakeApi({ 'POST /api/oura/callback': { status: 200, body: { connected: true } } })
      render(
        <StrictMode>
          <Tabs />
        </StrictMode>,
      ) // as in main.tsx: effects run twice in development, the code is still sent once
      expect(window.location.pathname).toBe('/')
      expect(window.location.search).toBe('')
      expect(await screen.findByText(oura.CONNECTED, { selector: '[role="status"]' })).toBeInTheDocument()
      expect(sentBody(fetchMock, 'POST', '/api/oura/callback')).toEqual({ code: CODE, state: 'good-state' })
      expect(calls(fetchMock, 'POST', '/api/oura/callback')).toHaveLength(1)
      // Status is loaded again after the connection is saved. (StrictMode runs the first load twice,
      // so count by order, not total.)
      const order = fetchMock.mock.calls.map(([p, init]) => `${init?.method ?? 'GET'} ${p}`)
      expect(order.lastIndexOf('GET /api/oura/status')).toBeGreaterThan(order.indexOf('POST /api/oura/callback'))
    })

    it('a failed sign-in shows the API message', async () => {
      window.history.replaceState(null, '', `/oura/callback/?code=${CODE}&state=old`)
      fakeApi({ 'POST /api/oura/callback': { status: 400, body: { detail: "Sign-in expired or didn't match. Try Connect again." } } })
      render(<Tabs />)
      expect(await screen.findByText("Sign-in expired or didn't match. Try Connect again.")).toBeInTheDocument()
      expect(window.location.search).toBe('')
    })

    it('cancelled at Oura: says so and sends nothing', async () => {
      window.history.replaceState(null, '', '/oura/callback/?error=access_denied&state=x')
      const fetchMock = fakeApi()
      render(<Tabs />)
      expect(await screen.findByText(oura.CANCELLED)).toBeInTheDocument()
      expect(calls(fetchMock, 'POST', '/api/oura/callback')).toHaveLength(0)
      expect(window.location.pathname).toBe('/')
    })
  })

  it('never logs the sign-in code, tokens, or scores', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => {}),
    )
    window.history.replaceState(null, '', `/oura/callback/?code=${CODE}&state=s`)
    fakeApi({
      'POST /api/oura/callback': { status: 400, body: { detail: 'bad' } },
      'POST /api/oura/refresh': { status: 503, body: { detail: 'busy' } },
    })
    render(<Tabs />)
    await screen.findByText('bad')
    await userEvent.click(within(ouraBar()).getByRole('button', { name: 'Refresh' }))
    await screen.findByText('busy')
    for (const spy of spies) {
      const logged = JSON.stringify(spy.mock.calls)
      expect(logged).not.toContain('SECRET')
      expect(logged).not.toContain('52.25')
    }
  })
})
