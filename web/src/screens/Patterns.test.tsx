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
type Avg = ReturnType<typeof avg> & { values?: number[] }
const TESTS = {
  from: '1999-12-01',
  to: '2000-01-14',
  nights: 30,
  tags: [
    {
      tag: 'late caffeine',
      tests: {
        sleep_score: test({ ...avg(68.5, 6), values: [66, 71, 62, 74, 68, 70] }, { ...avg(79.6, 8), values: [80, 76, 84, 73, 79, 82, 77, 86] }, 0.0005, 'unlikely_chance'),
        readiness: test(avg(72, 6), avg(78.3, 8), 0.21, 'could_be_chance'),
        avg_hrv: test(avg(41, 3), avg(47, 8), null, 'too_few'),
      },
    },
    {
      tag: 'reading',
      tests: {
        sleep_score: test({ ...avg(80, 8), values: [78, 82, 80, 79, 81, 80, 83, 77] }, { ...avg(68, 5), values: [66, 70, 68, 67, 69] }, 0.0213, 'unlikely_chance'),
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


  describe('#34 tag results in pictures and plain words', () => {
    const withTests = () => api({ ...PATTERNS, tests: TESTS })

    it('puts each clear finding first: a sentence, a dot chart of every night, and 1 time in N (AC1)', async () => {
      withTests()
      render(<Tabs />)
      await openPatterns()
      const stands = screen.getByRole('region', { name: 'What stands out' })
      const cards = within(stands).getAllByRole('article')
      // Strongest first: p 0.0005 (late caffeine, sleep) before p 0.0213 (reading, sleep).
      expect(cards.map((c) => c.getAttribute('aria-label'))).toEqual(['Sleep score lower after late caffeine', 'Sleep score higher after reading'])
      const first = cards[0]
      expect(within(first).getByText('On nights after late caffeine, sleep score averaged 68.5, vs 79.6 on other nights (6 vs 8 nights).')).toBeInTheDocument()
      expect(within(first).getByText('If this tag made no difference, a gap this big would turn up by luck less than 1 time in 1,000.')).toBeInTheDocument()
      const strip = within(first).getByRole('img')
      expect(strip.getAttribute('aria-label')).toBe(
        'Sleep score, each night as a dot. After late caffeine: 6 nights, average 68.5. Other nights: 8 nights, average 79.6.',
      )
      expect(strip.querySelectorAll('circle')).toHaveLength(14) // every night
      expect(within(cards[1]).getByText('If this tag made no difference, a gap this big would turn up by luck about 1 time in 46.')).toBeInTheDocument()
    })

    it('says when nothing stands out (AC2)', async () => {
      const unclear = {
        ...TESTS,
        tags: TESTS.tags.map((t) => ({
          ...t,
          tests: Object.fromEntries(Object.entries(t.tests).map(([k, v]) => [k, v.result === 'unlikely_chance' ? { ...v, p: 0.4, result: 'could_be_chance' } : v])),
        })),
      }
      api({ ...PATTERNS, tests: unclear })
      render(<Tabs />)
      await openPatterns()
      expect(screen.getByText('Nothing stands out yet. Patterns get clearer with more nights.')).toBeInTheDocument()
      expect(screen.getByText('No clear difference yet: late caffeine, reading.')).toBeInTheDocument()
    })

    it('shows every tested tag in one chart for the chosen score, clear ones brighter, and switches score (AC3)', async () => {
      withTests()
      render(<Tabs />)
      await openPatterns()
      const each = screen.getByRole('region', { name: 'Each tag' })
      expect(within(each).getByRole('button', { name: 'Sleep score' })).toHaveAttribute('aria-pressed', 'true')
      let chart = within(each).getByRole('img')
      expect(chart.getAttribute('aria-label')).toBe(
        'Sleep score, nights after each tag vs other nights. reading: 80 vs 68 (8 vs 5 nights); late caffeine: 68.5 vs 79.6 (6 vs 8 nights).',
      )
      expect([...chart.querySelectorAll('[data-clear]')].map((g) => g.getAttribute('data-clear'))).toEqual(['yes', 'yes'])

      await userEvent.click(within(each).getByRole('button', { name: 'Readiness' }))
      chart = within(each).getByRole('img')
      expect(chart.getAttribute('aria-label')).toContain('late caffeine: 72 vs 78.3 (6 vs 8 nights)')
      expect([...chart.querySelectorAll('[data-clear]')].map((g) => g.getAttribute('data-clear'))).toEqual(['no', 'no'])

      await userEvent.click(within(each).getByRole('button', { name: 'HRV' }))
      expect(within(screen.getByRole('img', { name: /^HRV, nights after each tag/ })).queryAllByText('late caffeine')).toHaveLength(0) // too few: not charted
    })

    it('puts untested tags in one short line, never as "could be chance" (AC4)', async () => {
      const withNap = { ...TESTS, tags: [...TESTS.tags, { tag: 'nap', tests: { sleep_score: test(avg(68, 3), avg(77, 16), null, 'too_few'), readiness: test(avg(70, 3), avg(76, 16), null, 'too_few'), avg_hrv: test(avg(45, 2), avg(48, 16), null, 'too_few') } }] }
      api({ ...PATTERNS, tests: withNap })
      render(<Tabs />)
      await openPatterns()
      expect(screen.getByText('Not enough nights to test yet: nap (3 nights with it).')).toBeInTheDocument()
      const main = screen.getByRole('region', { name: 'What stands out' }).closest('main')!
      expect(main.textContent).not.toMatch(/could be chance|signific|prove|p = |p < /i)
    })

    it('explains the method in a closed section, with never causes (AC5)', async () => {
      withTests()
      render(<Tabs />)
      await openPatterns()
      const how = screen.getByText('How this is worked out').closest('details')!
      expect(how).not.toHaveAttribute('open')
      expect(within(how).getByText(/at least 5 nights each way/)).toBeInTheDocument()
      expect(within(how).getByText(/about once in 35 tries/)).toBeInTheDocument()
      expect(within(how).getByText('These are possible patterns, never causes. Other things that happen on the same days can explain a gap.')).toBeInTheDocument()
      expect(
        within(how).getByText("Tested on all 30 nights with an entry the evening before, Dec 1 to Jan 14 (Welch's t-test, adjusted for several tags)."),
      ).toBeInTheDocument()
    })

    it('without test results (an older API), no tag section shows', async () => {
      api()
      render(<Tabs />)
      await openPatterns()
      expect(screen.queryByRole('region', { name: 'What stands out' })).not.toBeInTheDocument()
    })
  })

  it('never says a habit causes a score, and says what the numbers are', async () => {
    api({ ...PATTERNS, tests: TESTS })
    render(<Tabs />)
    await openPatterns()
    const main = screen.getByRole('region', { name: 'What stands out' }).closest('main')!
    const visible = main.textContent!.replace(NOTE, '').replace(/These are possible patterns, never causes\./, '')
    expect(visible).not.toMatch(/caus/i)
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
