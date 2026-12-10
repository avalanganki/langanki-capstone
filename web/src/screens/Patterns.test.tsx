import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { QUESTIONS, fakeApi } from '../test/fakeApi'
import { fakeSession, resetSupabase } from '../test/supabaseMock'

vi.mock('../supabase', () => import('../test/supabaseMock'))

const { Tabs } = await import('./Tabs')
const { NOTE, CONNECT, NOT_ENOUGH } = await import('../patterns')

const [Q1] = QUESTIONS
const avg = (a: number | null, n: number) => ({ avg: a, nights: n })

// Synthetic: 14 nights ending Jan 14, 2000; Jan 5 has no ring data.
const NIGHTS = Array.from({ length: 14 }, (_, i) => {
  const date = `2000-01-${String(i + 1).padStart(2, '0')}`
  if (i === 4) return { date, sleep_score: null, readiness: null, avg_hrv: null, tags: ['nap'] }
  const late = i % 3 === 0
  return { date, sleep_score: late ? 68 : 80, readiness: late ? 70 : 78, avg_hrv: late ? 41.25 : 50, tags: late ? ['late caffeine'] : ['reading'] }
})
const PATTERNS = {
  source: 'oura',
  days: 14,
  from: '2000-01-01',
  to: '2000-01-14',
  nights: NIGHTS,
  averages: { sleep_score: avg(76.3, 13), readiness: avg(75.5, 13), avg_hrv: avg(47.3, 13) },
  tags: [
    {
      tag: 'reading',
      nights: 8,
      other_nights: 5,
      with: { sleep_score: avg(80, 8), readiness: avg(78, 8), avg_hrv: avg(50, 8) },
      without: { sleep_score: avg(68, 5), readiness: avg(70, 5), avg_hrv: avg(41.3, 5) },
    },
    {
      tag: 'late caffeine',
      nights: 5,
      other_nights: 8,
      with: { sleep_score: avg(68, 5), readiness: avg(70, 5), avg_hrv: avg(41.3, 5) },
      without: { sleep_score: avg(80, 8), readiness: avg(null, 0), avg_hrv: avg(50, 8) },
    },
  ],
  too_few: [{ tag: 'nap', nights: 0, other_nights: 13 }],
}

// #33: what the API adds, over every stored night (synthetic).
const test = (w: Avg, wo: Avg, p: number | null, result: string) => ({ with: w, without: wo, p, result })
type Avg = ReturnType<typeof avg>
const TESTS = {
  from: '1999-12-01',
  to: '2000-01-14',
  nights: 30,
  tags: [
    {
      tag: 'late caffeine',
      tests: {
        sleep_score: test(avg(68.5, 6), avg(79.6, 8), 0.0005, 'unlikely_chance'),
        readiness: test(avg(72, 6), avg(78.3, 8), 0.21, 'could_be_chance'),
        avg_hrv: test(avg(41, 3), avg(47, 8), null, 'too_few'),
      },
    },
    {
      tag: 'reading',
      tests: {
        sleep_score: test(avg(80, 8), avg(68, 5), 0.0213, 'unlikely_chance'),
        readiness: test(avg(78, 8), avg(70, 5), 0.06, 'could_be_chance'),
        avg_hrv: test(avg(50, 8), avg(41.3, 5), 0.5, 'could_be_chance'),
      },
    },
  ],
}

function api(body: object = PATTERNS, overrides = {}) {
  return fakeApi({ 'GET /api/patterns': { status: 200, body }, ...overrides })
}

async function openPatterns() {
  await userEvent.click(screen.getByRole('button', { name: 'Patterns' }))
  return screen.findByRole('region', { name: 'Averages' })
}

describe('Patterns (#29)', () => {
  beforeEach(() => {
    resetSupabase(fakeSession)
    window.history.replaceState(null, '', '/')
  })
  afterEach(() => vi.unstubAllGlobals())

  it('saving on Tonight opens Patterns and shows the saved message there', async () => {
    api()
    render(<Tabs />)
    await userEvent.type(await screen.findByLabelText(Q1), 'Fine')
    for (let i = 0; i < 3; i++) await userEvent.click(screen.getByRole('button', { name: 'Next' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
    const nav = screen.getByRole('navigation', { name: 'Screens' })
    await vi.waitFor(() => expect(within(nav).getByRole('button', { name: 'Patterns' })).toHaveAttribute('aria-current', 'page'))
    expect(await screen.findByRole('region', { name: 'Averages' })).toBeVisible()
    const saved = screen.getAllByText(/^Saved your entry for/).filter((el) => el.closest('[hidden]') === null)
    expect(saved).toHaveLength(1)
  })

  it('shows the averages with how many nights each is based on', async () => {
    api()
    render(<Tabs />)
    const tiles = await openPatterns()
    const sleep = within(tiles).getByRole('group', { name: 'Average sleep score' })
    expect(sleep).toHaveTextContent('76.3')
    expect(sleep).toHaveTextContent('13 nights')
    expect(within(tiles).getByRole('group', { name: 'Average hrv' })).toHaveTextContent('47.3 ms')
    expect(screen.getByText(/Last 14 nights, Jan 1 to Jan 14\. From your Oura ring\./)).toBeInTheDocument()
  })

  it('charts sleep and readiness with a legend, gaps for no ring data, and a tooltip with the evening\'s tags', async () => {
    api()
    const { container } = render(<Tabs />)
    await openPatterns()
    const chart = screen.getByRole('figure', { name: 'Sleep score and readiness' })
    expect(within(within(chart).getByRole('list', { name: 'Legend' })).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Sleep score',
      'Readiness',
    ])
    const paths = [...chart.querySelectorAll('path')].map((p) => p.getAttribute('d') ?? '')
    expect(paths).toHaveLength(2)
    for (const d of paths) expect(d.match(/M/g)).toHaveLength(2) // broken at the no-ring night, never drawn through 0
    expect(chart.querySelectorAll('circle')).toHaveLength(26) // 13 nights x 2 series

    const plot = within(chart).getByRole('group')
    plot.focus()
    fireEvent.keyDown(plot, { key: 'ArrowRight' })
    const tip = within(chart).getByRole('status')
    expect(tip).toHaveTextContent('Night ending Jan 1')
    expect(tip).toHaveTextContent('Sleep score: 68')
    expect(tip).toHaveTextContent('Readiness: 70')
    expect(tip).toHaveTextContent('Evening before: late caffeine')
    for (let i = 0; i < 4; i++) fireEvent.keyDown(plot, { key: 'ArrowRight' })
    expect(within(chart).getByRole('status')).toHaveTextContent('Sleep score: No data')
    fireEvent.keyDown(plot, { key: 'Escape' })
    expect(within(chart).queryByRole('status')).not.toBeInTheDocument()
    expect(container).toBeTruthy()
  })

  it('charts HRV on its own, with no legend box', async () => {
    api()
    render(<Tabs />)
    await openPatterns()
    const hrv = screen.getByRole('figure', { name: 'HRV (ms)' })
    expect(within(hrv).queryByRole('list', { name: 'Legend' })).not.toBeInTheDocument()
    const plot = within(hrv).getByRole('group')
    fireEvent.keyDown(plot, { key: 'ArrowLeft' }) // from the end
    expect(within(hrv).getByRole('status')).toHaveTextContent('HRV: 50 ms')
  })

  it('words tag cards from the template, every number with its night count', async () => {
    api()
    render(<Tabs />)
    await openPatterns()
    const card = screen.getByRole('article', { name: 'late caffeine' })
    expect(within(card).getByText('Nights after late caffeine: sleep score 68 (5 nights). Other nights: 80 (8 nights).')).toBeInTheDocument()
    expect(within(card).getByText('Readiness 70 (5 nights). Other nights: No data (0 nights).')).toBeInTheDocument()
    expect(within(card).getByText('HRV 41.3 ms (5 nights). Other nights: 50 ms (8 nights).')).toBeInTheDocument()
    expect(screen.getByText('Not enough nights yet to compare: nap (0 with, 13 without).')).toBeInTheDocument()
    expect(screen.getAllByRole('article').map((a) => a.getAttribute('aria-label'))).toEqual(['reading', 'late caffeine'])
  })

  describe('#33 tag statistics', () => {
    it('adds a result line per score with p and both night counts, and too few with no p (AC1, AC2)', async () => {
      api({ ...PATTERNS, tests: TESTS })
      render(<Tabs />)
      await openPatterns()
      const card = screen.getByRole('article', { name: 'late caffeine' })
      expect(within(card).getByText('Sleep score: unlikely to be chance alone (p < 0.001, 6 vs 8 nights).')).toBeInTheDocument()
      expect(within(card).getByText('Readiness: could be chance (p = 0.21, 6 vs 8 nights).')).toBeInTheDocument()
      expect(within(card).getByText('HRV: too few nights to test (3 vs 8 nights).')).toBeInTheDocument()
      const reading = screen.getByRole('article', { name: 'reading' })
      expect(within(reading).getByText('Sleep score: unlikely to be chance alone (p = 0.02, 8 vs 5 nights).')).toBeInTheDocument()
    })

    it('says what the tests ran on: every stored night and the span (AC4)', async () => {
      api({ ...PATTERNS, tests: TESTS })
      render(<Tabs />)
      await openPatterns()
      expect(
        screen.getByText(
          "Tested on all 30 nights with an entry the evening before, Dec 1 to Jan 14 (Welch's t-test, adjusted for several tags).",
        ),
      ).toBeInTheDocument()
    })

    it('never says significant, proves, or causes, and keeps the note (AC5)', async () => {
      api({ ...PATTERNS, tests: TESTS })
      render(<Tabs />)
      await openPatterns()
      const main = screen.getByRole('region', { name: 'Tags' }).closest('main')!
      expect(main.textContent!.replace(NOTE, '')).not.toMatch(/caus|signific|prove/i)
      expect(within(main).getByText(NOTE)).toBeInTheDocument()
    })

    it('without test results (an older API), the cards show as before', async () => {
      api()
      render(<Tabs />)
      await openPatterns()
      expect(screen.queryByText(/to be chance|too few nights to test|Tested on all/)).not.toBeInTheDocument()
    })
  })

  it('never says a habit causes a score, and says what the numbers are', async () => {
    api()
    render(<Tabs />)
    await openPatterns()
    const main = screen.getByRole('region', { name: 'Tags' }).closest('main')!
    expect(main.textContent!.replace(NOTE, '')).not.toMatch(/caus/i)
    expect(within(main).getByText(NOTE)).toBeInTheDocument()
  })

  it('has a night-by-night table, newest first, with No data and the evening tags', async () => {
    api()
    render(<Tabs />)
    await openPatterns()
    const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(14)
    expect(rows[0]).toHaveTextContent('Jan 14')
    const gap = rows.find((r) => r.textContent?.startsWith('Jan 5'))!
    expect(within(gap).getAllByText('No data')).toHaveLength(3)
    expect(gap).toHaveTextContent('nap')
  })

  it('not connected: asks to connect, with no sample data', async () => {
    api({ source: 'none' }, { 'GET /api/oura/status': { status: 200, body: { configured: true, connected: false, last_updated: null } } })
    render(<Tabs />)
    await userEvent.click(screen.getByRole('button', { name: 'Patterns' }))
    expect(await screen.findByText(CONNECT)).toBeInTheDocument()
    const patterns = screen.getByText(CONNECT).closest('main')!
    expect(within(patterns).getByRole('button', { name: 'Connect Oura' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Averages' })).not.toBeInTheDocument()
    expect(patterns.textContent).not.toMatch(/Sample data/)
  })

  it('labels demo data on the demo copy', async () => {
    api({ ...PATTERNS, source: 'demo' })
    render(<Tabs />)
    await openPatterns()
    expect(screen.getByText(/Demo data\. Not real Oura data\./)).toBeInTheDocument()
  })

  it('says when there are not enough nights yet', async () => {
    const empty = NIGHTS.map((n) => ({ ...n, sleep_score: null, readiness: null, avg_hrv: null, tags: [] }))
    api({ ...PATTERNS, nights: empty, averages: { sleep_score: avg(null, 0), readiness: avg(null, 0), avg_hrv: avg(null, 0) }, tags: [], too_few: [] })
    render(<Tabs />)
    await userEvent.click(screen.getByRole('button', { name: 'Patterns' }))
    expect(await screen.findByText(NOT_ENOUGH)).toBeInTheDocument()
    expect(screen.queryByRole('figure')).not.toBeInTheDocument()
  })

  it('reloads each time the tab opens', async () => {
    const fetchMock = api()
    render(<Tabs />)
    await openPatterns()
    await userEvent.click(screen.getByRole('button', { name: 'Tonight' }))
    await openPatterns()
    const calls = fetchMock.mock.calls.map(([p]) => p).filter((p) => p.startsWith('/api/patterns'))
    expect(calls).toHaveLength(2)
    expect(calls[0]).toMatch(/^\/api\/patterns\?to=\d{4}-\d{2}-\d{2}$/) // the browser's own date (#30)
  })

  it('shows the API error', async () => {
    api(PATTERNS, { 'GET /api/patterns': { status: 503, body: { detail: "Couldn't reach the database. Try again." } } })
    render(<Tabs />)
    await userEvent.click(screen.getByRole('button', { name: 'Patterns' }))
    expect(await screen.findByText("Couldn't reach the database. Try again.")).toBeInTheDocument()
  })

  it('never logs scores or tags', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}))
    api()
    render(<Tabs />)
    await openPatterns()
    fireEvent.keyDown(within(screen.getByRole('figure', { name: 'Sleep score and readiness' })).getByRole('group'), { key: 'ArrowRight' })
    for (const spy of spies) {
      const logged = JSON.stringify(spy.mock.calls)
      expect(logged).not.toContain('41.25')
      expect(logged).not.toContain('late caffeine')
      spy.mockRestore()
    }
  })
})
