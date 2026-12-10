import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { QUESTIONS, fakeApi, sentBody } from '../test/fakeApi'
import { fakeSession, resetSupabase } from '../test/supabaseMock'

vi.mock('../supabase', () => import('../test/supabaseMock'))

const { Tabs } = await import('./Tabs')
const { EMPTY } = await import('./PastEntries')
const { PRIVACY_LINE } = await import('./Tonight')

const [Q1, Q2, Q3] = QUESTIONS
const ANSWER = 'Flat until a 3pm espresso' // synthetic
const SCORE = { question: 'How did your body feel today?', lead_in: 'Your readiness was low this morning.', kind: 'score' }

const NEWER = {
  id: 2,
  entry_date: '2000-01-05',
  answers: [
    { question: Q1, answer: ANSWER },
    { question: Q2, answer: '' },
    { question: Q3, answer: 'Reading' },
  ],
  tags: ['stress', 'low energy'],
  suggested_tags: ['low energy'],
  tag_sources: [
    { tag: 'stress', source: 'typed' },
    { tag: 'low energy', source: 'suggested' },
  ],
  night_before: { status: 'linked', night_date: '2000-01-05', sleep_score: 72, readiness: 65, avg_hrv: 48 },
  next_night: { status: 'linked', night_date: '2000-01-06', sleep_score: 81, readiness: null, avg_hrv: 52.25 },
}

const OLDER = {
  id: 1,
  entry_date: '2000-01-04',
  answers: [
    { question: Q1, answer: 'Fine', kind: 'base', lead_in: null },
    { question: Q2, answer: 'Noon', kind: 'base', lead_in: null },
    { question: Q3, answer: 'Stretching', kind: 'base', lead_in: null },
    { ...SCORE, answer: 'Stiff legs' },
  ],
  tags: [],
  suggested_tags: [],
  tag_sources: [],
  night_before: { status: 'not_fetched', night_date: '2000-01-04' },
  next_night: { status: 'no_ring_data', night_date: '2000-01-05' },
}

type Entry = typeof NEWER | typeof OLDER

function api(entries: Entry[] = [NEWER, OLDER], overrides = {}) {
  return fakeApi({
    'GET /api/entries': { status: 200, body: { entries } },
    ...overrides,
  })
}

function editForm() {
  return screen.getByRole('region', { name: /^Edit / })
}

async function openPast() {
  await userEvent.click(screen.getByRole('button', { name: 'Past entries' }))
}

async function openEntry(name: RegExp) {
  await openPast()
  await userEvent.click(await screen.findByRole('button', { name }))
}

describe('Past entries', () => {
  beforeEach(() => resetSupabase(fakeSession))
  afterEach(() => vi.unstubAllGlobals())

  describe('tab bar', () => {
    it('starts on Tonight and switches screens', async () => {
      api()
      render(<Tabs />)
      const nav = screen.getByRole('navigation', { name: 'Screens' })
      expect(within(nav).getByRole('button', { name: 'Tonight' })).toHaveAttribute('aria-current', 'page')
      expect(await screen.findByLabelText(Q1)).toBeVisible()

      await openPast()
      expect(within(nav).getByRole('button', { name: 'Past entries' })).toHaveAttribute('aria-current', 'page')
      expect(within(nav).getByRole('button', { name: 'Tonight' })).not.toHaveAttribute('aria-current')
      expect(await screen.findByText('2 entries.')).toBeVisible()
      expect(screen.getByLabelText(Q1)).not.toBeVisible()
    })

    it('keeps a half-written check-in when switching tabs', async () => {
      api()
      render(<Tabs />)
      await userEvent.type(await screen.findByLabelText(Q1), ANSWER)
      await openPast()
      await userEvent.click(screen.getByRole('button', { name: 'Tonight' }))
      expect(screen.getByLabelText(Q1)).toHaveValue(ANSWER)
    })

    it('reloads the list each time the tab opens', async () => {
      const fetchMock = api()
      render(<Tabs />)
      await openPast()
      await screen.findByText('2 entries.')
      await userEvent.click(screen.getByRole('button', { name: 'Tonight' }))
      await openPast()
      const calls = fetchMock.mock.calls.filter(([p, init]) => p === '/api/entries' && (init?.method ?? 'GET') === 'GET')
      expect(calls).toHaveLength(2)
    })
  })

  describe('list', () => {
    it('shows entries in the order the API gives (newest first), with dates, tags, and the count', async () => {
      api()
      render(<Tabs />)
      await openPast()
      const rows = within(await screen.findByRole('list')).getAllByRole('button')
      expect(rows.map((r) => r.textContent)).toEqual(['Wed, Jan 5, 2000stress, low energy', 'Tue, Jan 4, 2000No tags'])
      expect(screen.getByText('2 entries.')).toBeInTheDocument()
    })

    it('says "1 entry." for one', async () => {
      api([NEWER])
      render(<Tabs />)
      await openPast()
      expect(await screen.findByText('1 entry.')).toBeInTheDocument()
    })

    it('shows the empty state', async () => {
      api([])
      render(<Tabs />)
      await openPast()
      expect(await screen.findByText(EMPTY)).toBeInTheDocument()
    })

    it('shows a load error', async () => {
      api([], { 'GET /api/entries': { status: 503, body: { detail: "Couldn't reach the database. Try again." } } })
      render(<Tabs />)
      await openPast()
      expect(await screen.findByText("Couldn't reach the database. Try again.")).toBeInTheDocument()
    })
  })

  describe('one entry', () => {
    it('shows answers, No answer, and tags with (suggested)', async () => {
      api()
      render(<Tabs />)
      await openEntry(/Wed, Jan 5, 2000/)
      const entry = screen.getByRole('region', { name: 'Wed, Jan 5, 2000' })
      expect(within(entry).getByText(ANSWER)).toBeInTheDocument()
      expect(within(entry).getByText('No answer')).toBeInTheDocument()
      expect(within(entry).getByText('Tags: stress, low energy (suggested)')).toBeInTheDocument()
    })

    it('a sleep card at the top shows the night before and that night, with No data for a missing score', async () => {
      api()
      render(<Tabs />)
      await openEntry(/Wed, Jan 5, 2000/)
      const entry = screen.getByRole('region', { name: 'Wed, Jan 5, 2000' })
      const card = within(entry).getByRole('region', { name: 'Sleep' })
      // The card comes before the answers.
      expect(card.compareDocumentPosition(within(entry).getByText(ANSWER)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

      const before = within(card).getByRole('group', { name: 'Night before, woke up Jan 5' })
      expect(within(before).getByRole('group', { name: 'Readiness: 65' })).toBeInTheDocument()
      expect(within(before).getByRole('group', { name: 'Sleep: 72' })).toBeInTheDocument()
      expect(within(before).getByRole('group', { name: 'HRV (ms): 48' })).toBeInTheDocument()

      const after = within(card).getByRole('group', { name: 'That night, woke up Jan 6' })
      expect(within(after).getByRole('group', { name: 'Readiness: No data' })).toBeInTheDocument()
      expect(within(after).getByRole('group', { name: 'Sleep: 81' })).toBeInTheDocument()
      expect(within(after).getByRole('group', { name: 'HRV (ms): 52.3' })).toBeInTheDocument()
      expect(within(card).queryByText('0')).not.toBeInTheDocument()
    })

    it('shows a lead-in above a score question, No tags, and the no-ring-data line', async () => {
      api()
      render(<Tabs />)
      await openEntry(/Tue, Jan 4, 2000/)
      expect(screen.getByText(SCORE.lead_in)).toBeInTheDocument()
      expect(screen.getByText(SCORE.question)).toBeInTheDocument()
      expect(screen.getByText('Stiff legs')).toBeInTheDocument()
      expect(screen.getByText('Tags: No tags')).toBeInTheDocument()
      const card = screen.getByRole('region', { name: 'Sleep' })
      expect(within(within(card).getByRole('group', { name: 'Night before, woke up Jan 4' })).getByText('Not fetched from Oura yet.')).toBeInTheDocument()
      expect(within(within(card).getByRole('group', { name: 'That night, woke up Jan 5' })).getByText('No ring data for this night.')).toBeInTheDocument()
    })

    it('not connected: the card shows one line instead of two rows', async () => {
      api([{ ...NEWER, night_before: { status: 'not_connected' }, next_night: { status: 'not_connected' } } as Entry])
      render(<Tabs />)
      await openEntry(/Wed, Jan 5, 2000/)
      const card = screen.getByRole('region', { name: 'Sleep' })
      expect(within(card).getByText('Connect Oura to see your sleep scores.')).toBeInTheDocument()
      expect(within(card).queryByRole('group')).not.toBeInTheDocument()
    })

    it('Back returns to the list', async () => {
      api()
      render(<Tabs />)
      await openEntry(/Wed, Jan 5, 2000/)
      await userEvent.click(screen.getByRole('button', { name: 'Back' }))
      expect(screen.getByText('2 entries.')).toBeInTheDocument()
    })
  })

  describe('edit', () => {
    const updated = (body: { answers: { question: string; answer: string }[]; tags: string[] }) => ({
      status: 200,
      body: {
        ...NEWER,
        answers: body.answers,
        tags: body.tags,
        tag_sources: body.tags.map((tag) => ({ tag, source: 'typed' })),
      },
    })

    it('shows the date as text and fills the saved answers and tags', async () => {
      api()
      render(<Tabs />)
      await openEntry(/Wed, Jan 5, 2000/)
      await userEvent.click(screen.getByRole('button', { name: 'Edit' }))
      expect(screen.getByText('Date: Wed, Jan 5, 2000')).toBeInTheDocument()
      expect(screen.queryByRole('textbox', { name: /date/i })).not.toBeInTheDocument()
      expect(within(editForm()).getByLabelText(Q1)).toHaveValue(ANSWER)
      expect(within(editForm()).getByLabelText(Q2)).toHaveValue('')
      expect(screen.getByRole('button', { name: 'Remove stress' })).toBeInTheDocument()
    })

    it('Save changes sends answers in order, tags, and the Claude tags still there, then shows the update', async () => {
      const fetchMock = api(undefined, { 'PUT /api/entries/2': updated })
      render(<Tabs />)
      await openEntry(/Wed, Jan 5, 2000/)
      await userEvent.click(screen.getByRole('button', { name: 'Edit' }))
      await userEvent.clear(within(editForm()).getByLabelText(Q1))
      await userEvent.type(within(editForm()).getByLabelText(Q1), 'Better')
      await userEvent.click(screen.getByRole('button', { name: 'Remove stress' }))
      await userEvent.type(within(editForm()).getByLabelText('Add a tag'), 'Nap{enter}')
      await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))

      expect(await screen.findByText('Updated your entry for 2000-01-05.')).toBeInTheDocument()
      expect(sentBody(fetchMock, 'PUT', '/api/entries/2')).toEqual({
        answers: [
          { question: Q1, answer: 'Better' },
          { question: Q2, answer: '' },
          { question: Q3, answer: 'Reading' },
        ],
        tags: ['low energy', 'nap'],
        suggested_tags: ['low energy'], // #32: still Claude's, so still marked suggested
      })
      expect(screen.getByText('Better')).toBeInTheDocument()
      expect(screen.getByText('Tags: low energy, nap')).toBeInTheDocument()
    })

    it('Cancel sends nothing and changes nothing', async () => {
      const fetchMock = api()
      render(<Tabs />)
      await openEntry(/Wed, Jan 5, 2000/)
      await userEvent.click(screen.getByRole('button', { name: 'Edit' }))
      await userEvent.type(within(editForm()).getByLabelText(Q1), ' changed')
      await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
      expect(screen.getByText(ANSWER)).toBeInTheDocument()
      expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(false)
    })

    it('all blank shows the API message and keeps the edits', async () => {
      const detail = 'Answer at least one question to save.'
      api(undefined, { 'PUT /api/entries/2': { status: 400, body: { detail } } })
      render(<Tabs />)
      await openEntry(/Wed, Jan 5, 2000/)
      await userEvent.click(screen.getByRole('button', { name: 'Edit' }))
      await userEvent.clear(within(editForm()).getByLabelText(Q1))
      await userEvent.clear(within(editForm()).getByLabelText(Q3))
      await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
      expect(await screen.findByText(detail)).toBeInTheDocument()
      expect(within(editForm()).getByLabelText(Q1)).toHaveValue('')
      expect(screen.getByRole('button', { name: 'Save changes' })).toBeInTheDocument()
    })

    it('Suggest tags sends only the 3 base pairs, never the score pair, then Save sends the suggestion', async () => {
      const fetchMock = api(undefined, {
        'POST /api/tags/suggest': { status: 200, body: { tags: [{ tag: 'sore', is_new: true }] } },
        'PUT /api/entries/1': updated,
      })
      render(<Tabs />)
      await openEntry(/Tue, Jan 4, 2000/)
      await userEvent.click(screen.getByRole('button', { name: 'Edit' }))
      expect(screen.getByText(PRIVACY_LINE)).toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: 'Suggest tags' }))
      expect(await screen.findByText('New tags: sore. Swap in an existing tag if one fits.')).toBeInTheDocument()
      const body = sentBody(fetchMock, 'POST', '/api/tags/suggest')
      expect(body).toEqual({
        pairs: [
          { question: Q1, answer: 'Fine' },
          { question: Q2, answer: 'Noon' },
          { question: Q3, answer: 'Stretching' },
        ],
        tags: [],
      })
      expect(JSON.stringify(body)).not.toContain('Stiff legs')
      expect(JSON.stringify(body)).not.toContain(SCORE.lead_in)

      await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
      await screen.findByText('Updated your entry for 2000-01-04.')
      expect((sentBody(fetchMock, 'PUT', '/api/entries/1') as { suggested_tags: string[] }).suggested_tags).toEqual(['sore'])
    })

    it('Suggest tags includes a saved follow-up, marked as one (#23)', async () => {
      const FOLLOW = 'How long was the run?'
      const withFollow = { ...NEWER, answers: [...NEWER.answers, { question: FOLLOW, answer: '40 minutes', kind: 'follow_up', lead_in: null }] }
      const fetchMock = api([withFollow as Entry], { 'POST /api/tags/suggest': { status: 200, body: { tags: [] } } })
      render(<Tabs />)
      await openEntry(/Wed, Jan 5, 2000/)
      await userEvent.click(screen.getByRole('button', { name: 'Edit' }))
      await userEvent.click(screen.getByRole('button', { name: 'Suggest tags' }))
      await vi.waitFor(() => expect(sentBody(fetchMock, 'POST', '/api/tags/suggest')).toBeDefined())
      expect((sentBody(fetchMock, 'POST', '/api/tags/suggest') as { pairs: unknown[] }).pairs).toEqual([
        { question: Q1, answer: ANSWER },
        { question: Q2, answer: '' },
        { question: Q3, answer: 'Reading' },
        { question: FOLLOW, answer: '40 minutes', kind: 'follow_up' },
      ])
    })

    it('#26: Suggest sends the entry\'s tags and skips near-duplicates', async () => {
      const fetchMock = api(undefined, {
        'POST /api/tags/suggest': { status: 200, body: { tags: [{ tag: 'energy', is_new: true }, { tag: 'nap', is_new: false }] } },
      })
      render(<Tabs />)
      await openEntry(/Wed, Jan 5, 2000/)
      await userEvent.click(screen.getByRole('button', { name: 'Edit' }))
      await userEvent.click(screen.getByRole('button', { name: 'Suggest tags' }))
      expect(await screen.findByRole('button', { name: 'Remove nap' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Remove energy' })).not.toBeInTheDocument() // overlaps "low energy"
      expect((sentBody(fetchMock, 'POST', '/api/tags/suggest') as { tags: string[] }).tags).toEqual(['stress', 'low energy'])
    })

    describe('#32 tags after the answers change', () => {
      const CHANGED = 'Your answers changed. Check your tags.'
      const HINT = 'Suggest tags replaces the tags Claude added earlier and keeps the ones you typed.'

      it('shows the line, then Suggest replaces Claude\'s earlier tags and keeps typed ones (AC1, AC2, AC4)', async () => {
        const fetchMock = api(undefined, {
          'POST /api/tags/suggest': { status: 200, body: { tags: [{ tag: 'tea', is_new: true }] } },
          'PUT /api/entries/2': updated,
        })
        render(<Tabs />)
        await openEntry(/Wed, Jan 5, 2000/)
        await userEvent.click(screen.getByRole('button', { name: 'Edit' }))
        expect(screen.queryByText(CHANGED, { exact: false })).not.toBeInTheDocument()
        await userEvent.clear(within(editForm()).getByLabelText(Q1))
        await userEvent.type(within(editForm()).getByLabelText(Q1), 'Calm afternoon')
        expect(screen.getByRole('status')).toHaveTextContent(`${CHANGED} ${HINT}`)

        await userEvent.click(screen.getByRole('button', { name: 'Suggest tags' }))
        expect(await screen.findByRole('button', { name: 'Remove tea' })).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: 'Remove low energy' })).not.toBeInTheDocument() // Claude's, replaced
        expect(screen.getByRole('button', { name: 'Remove stress' })).toBeInTheDocument() // typed, kept
        expect((sentBody(fetchMock, 'POST', '/api/tags/suggest') as { tags: string[] }).tags).toEqual(['stress'])
        expect(screen.queryByText(CHANGED, { exact: false })).not.toBeInTheDocument() // tags match the answers again

        await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
        await screen.findByText('Updated your entry for 2000-01-05.')
        const sent = sentBody(fetchMock, 'PUT', '/api/entries/2') as { tags: string[]; suggested_tags: string[] }
        expect(sent.tags).toEqual(['stress', 'tea'])
        expect(sent.suggested_tags).toEqual(['tea'])
      })

      it('unchanged answers: no line, and Suggest removes nothing (AC3)', async () => {
        const fetchMock = api(undefined, {
          'POST /api/tags/suggest': { status: 200, body: { tags: [{ tag: 'nap', is_new: false }] } },
          'PUT /api/entries/2': updated,
        })
        render(<Tabs />)
        await openEntry(/Wed, Jan 5, 2000/)
        await userEvent.click(screen.getByRole('button', { name: 'Edit' }))
        await userEvent.click(screen.getByRole('button', { name: 'Suggest tags' }))
        expect(await screen.findByRole('button', { name: 'Remove nap' })).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Remove low energy' })).toBeInTheDocument()
        expect(screen.queryByText(CHANGED, { exact: false })).not.toBeInTheDocument()
        await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
        await screen.findByText('Updated your entry for 2000-01-05.')
        expect((sentBody(fetchMock, 'PUT', '/api/entries/2') as { suggested_tags: string[] }).suggested_tags).toEqual([
          'low energy',
          'nap',
        ])
      })

      it('an entry from before tag sources keeps every tag, since all count as typed', async () => {
        const preSource = { ...NEWER, suggested_tags: [], tag_sources: NEWER.tags.map((tag) => ({ tag, source: 'typed' })) }
        api([preSource as Entry], { 'POST /api/tags/suggest': { status: 200, body: { tags: [{ tag: 'tea', is_new: true }] } } })
        render(<Tabs />)
        await openEntry(/Wed, Jan 5, 2000/)
        await userEvent.click(screen.getByRole('button', { name: 'Edit' }))
        await userEvent.type(within(editForm()).getByLabelText(Q1), ' and tea')
        expect(screen.getByRole('status')).toHaveTextContent(CHANGED)
        expect(screen.getByRole('status')).not.toHaveTextContent(HINT) // no Claude tags to replace
        await userEvent.click(screen.getByRole('button', { name: 'Suggest tags' }))
        expect(await screen.findByRole('button', { name: 'Remove tea' })).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Remove stress' })).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Remove low energy' })).toBeInTheDocument()
      })
    })

    it('without a Claude key, says suggestions are off', async () => {
      api(undefined, { 'GET /api/tags/status': { status: 200, body: { on: false } } })
      render(<Tabs />)
      await openEntry(/Wed, Jan 5, 2000/)
      await userEvent.click(screen.getByRole('button', { name: 'Edit' }))
      expect(screen.getAllByText('Tag suggestions are off (no Claude API key).').length).toBeGreaterThan(0)
      const edit = screen.getByRole('region', { name: 'Edit Wed, Jan 5, 2000' })
      expect(within(edit).queryByRole('button', { name: 'Suggest tags' })).not.toBeInTheDocument()
    })
  })

  describe('delete', () => {
    it('asks first, and Cancel keeps the entry', async () => {
      const fetchMock = api()
      render(<Tabs />)
      await openEntry(/Wed, Jan 5, 2000/)
      await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
      expect(screen.getByText("Delete your entry for 2000-01-05? This can't be undone.")).toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
      expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument()
      expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false)
    })

    it('Yes, delete removes it and says which date', async () => {
      const fetchMock = api(undefined, { 'DELETE /api/entries/2': { status: 204 } })
      render(<Tabs />)
      await openEntry(/Wed, Jan 5, 2000/)
      await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
      await userEvent.click(screen.getByRole('button', { name: 'Yes, delete' }))
      expect(await screen.findByText('Deleted your entry for 2000-01-05.')).toBeInTheDocument()
      expect(screen.getByText('1 entry.')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Wed, Jan 5, 2000/ })).not.toBeInTheDocument()
      expect(fetchMock.mock.calls.some(([p, init]) => p === '/api/entries/2' && init?.method === 'DELETE')).toBe(true)
    })

    it('the last entry deleted still shows the message above the empty state', async () => {
      api([NEWER], { 'DELETE /api/entries/2': { status: 204 } })
      render(<Tabs />)
      await openEntry(/Wed, Jan 5, 2000/)
      await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
      await userEvent.click(screen.getByRole('button', { name: 'Yes, delete' }))
      expect(await screen.findByText('Deleted your entry for 2000-01-05.')).toBeInTheDocument()
      expect(screen.getByText(EMPTY)).toBeInTheDocument()
    })
  })

  it('never logs answers, tags, or scores', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => {}),
    )
    api(undefined, { 'PUT /api/entries/2': { status: 400, body: { detail: 'blank' } } })
    render(<Tabs />)
    await openEntry(/Wed, Jan 5, 2000/)
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await screen.findByText('blank')
    for (const spy of spies) {
      const logged = JSON.stringify(spy.mock.calls)
      expect(logged).not.toContain(ANSWER)
      expect(logged).not.toContain('low energy')
      expect(logged).not.toContain('52.25')
      spy.mockRestore()
    }
  })
})
