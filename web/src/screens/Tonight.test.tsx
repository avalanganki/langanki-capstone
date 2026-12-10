import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NIGHTS, QUESTIONS, QUESTION_LIST, fakeApi, requestedPaths, sentBody } from '../test/fakeApi'
import { fakeSession, resetSupabase } from '../test/supabaseMock'

vi.mock('../supabase', () => import('../test/supabaseMock'))

const { Tonight: TonightScreen, PRIVACY_LINE, TAGS_OFF } = await import('./Tonight')
const { useOura } = await import('../oura')

/** Tonight with the shared Oura state, as Tabs gives it. */
function Tonight() {
  const oura = useOura()
  return <TonightScreen oura={oura} />
}
const { todayIso } = await import('../dates')

const [Q1, Q2, Q3] = QUESTIONS
const ANSWER = 'Flat until a 3pm espresso' // synthetic

async function answer(text: string) {
  const box = await screen.findByRole('textbox', { name: /\?$/ })
  if (text) await userEvent.type(box, text)
  await userEvent.click(screen.getByRole('button', { name: 'Next' }))
}

async function toTags(first = ANSWER) {
  await answer(first)
  await answer('')
  await answer('Reading')
  await screen.findByRole('region', { name: 'Tags' })
}

async function waitForCall(fetchMock: ReturnType<typeof fakeApi>, path: string) {
  await vi.waitFor(() => expect(fetchMock.mock.calls.some(([p]) => p === path)).toBe(true))
}

function tagPills() {
  const list = screen.queryByRole('list')
  return list ? within(list).getAllByRole('button').map((b) => b.textContent?.replace(' ×', '')) : []
}

describe('Tonight', () => {
  beforeEach(() => resetSupabase(fakeSession))
  afterEach(() => vi.unstubAllGlobals())

  describe('score questions (#22)', () => {
    const LOW = { question: 'How did your body feel today?', lead_in: 'Your readiness was low this morning.', kind: 'score' }
    const HIGH = { question: 'How did your morning go?', lead_in: 'Your sleep score was high last night.', kind: 'score' }
    const SCORE_ANSWER = 'Stiff legs after the long run' // synthetic
    const withScore = (score: object) => ({ status: 200, body: { questions: [...QUESTION_LIST, score] } })
    const todayPath = () => `GET /api/questions?date=${todayIso()}`

    async function changeDate(value: string) {
      const date = screen.getByLabelText('Entry date')
      await userEvent.clear(date)
      await userEvent.type(date, value)
    }

    it("asks for the entry date first, then loads that date's questions", async () => {
      const fetchMock = fakeApi()
      render(<Tonight />)
      await screen.findByLabelText(Q1)
      const date = screen.getByLabelText('Entry date')
      expect(date.compareDocumentPosition(screen.getByLabelText(Q1)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(requestedPaths(fetchMock, '/api/questions')).toEqual([`/api/questions?date=${todayIso()}`])
    })

    it('shows the lead-in above the score question, after the 3 usual ones', async () => {
      fakeApi({ [todayPath()]: withScore(LOW) })
      render(<Tonight />)
      await answer('Fine')
      await answer('')
      await answer('Reading')
      expect(screen.getByText(LOW.lead_in)).toBeInTheDocument()
      expect(screen.getByLabelText(LOW.question)).toHaveAccessibleDescription(LOW.lead_in)
      await answer(SCORE_ANSWER)
      await screen.findByRole('region', { name: 'Tags' })
      expect(screen.getByText(LOW.lead_in)).toBeInTheDocument() // still shown with its answer
      expect(screen.getByText(SCORE_ANSWER)).toBeInTheDocument()
    })

    it('shows no lead-in on an ordinary night', async () => {
      fakeApi()
      render(<Tonight />)
      await toTags()
      expect(screen.queryByText(/this morning\.|last night\./)).not.toBeInTheDocument()
    })

    it('changing the date reloads the questions and keeps the usual answers', async () => {
      const fetchMock = fakeApi({ 'GET /api/questions?date=2000-01-05': withScore(LOW) })
      render(<Tonight />)
      await answer(ANSWER)
      await changeDate('2000-01-05')
      expect(requestedPaths(fetchMock, '/api/questions')).toContain('/api/questions?date=2000-01-05')
      await userEvent.click(screen.getByRole('button', { name: 'Back' }))
      expect(screen.getByLabelText(Q1)).toHaveValue(ANSWER)
      await answer('') // Q1 keeps its answer
      await answer('')
      await answer('')
      expect(await screen.findByText(LOW.lead_in)).toBeInTheDocument()
    })

    it('drops the score answer when the score question changes, and keeps it when it stays', async () => {
      const fetchMock = fakeApi({
        [todayPath()]: withScore(LOW),
        'GET /api/questions?date=2000-01-05': withScore(LOW),
        'GET /api/questions?date=2000-01-06': withScore(HIGH),
      })
      render(<Tonight />)
      await answer('Fine')
      await answer('')
      await answer('')
      await answer(SCORE_ANSWER)
      await screen.findByRole('region', { name: 'Tags' })

      await changeDate('2000-01-05') // same score question: answer kept
      await screen.findByText(SCORE_ANSWER)
      await changeDate('2000-01-06') // different score question: answer dropped
      expect(await screen.findByText(HIGH.lead_in)).toBeInTheDocument()
      expect(screen.queryByText(SCORE_ANSWER)).not.toBeInTheDocument()
      expect(screen.getByText('Fine')).toBeInTheDocument() // base answer kept
      await changeDate('2000-01-05') // back to the first score question: the dropped answer stays gone
      expect(await screen.findByText(LOW.lead_in)).toBeInTheDocument()
      expect(screen.queryByText(SCORE_ANSWER)).not.toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: 'Save' }))
      await screen.findByText('Saved your entry for Jan 5.')
      const sent = sentBody(fetchMock, 'POST', '/api/entries') as { answers: { answer: string }[] }
      expect(JSON.stringify(sent)).not.toContain(SCORE_ANSWER)
    })

    it('Suggest tags sends only the 3 usual pairs: no score answer or lead-in', async () => {
      const fetchMock = fakeApi({ [todayPath()]: withScore(LOW) })
      render(<Tonight />)
      await answer('Fine')
      await answer('')
      await answer('Reading')
      await answer(SCORE_ANSWER)
      await screen.findByRole('region', { name: 'Tags' })
      expect(screen.getByText(PRIVACY_LINE)).toBeInTheDocument()
      expect(PRIVACY_LINE).toContain('only your answers to the three nightly questions')
      await userEvent.click(screen.getByRole('button', { name: 'Suggest tags' }))
      await waitForCall(fetchMock, '/api/tags/suggest')
      const body = sentBody(fetchMock, 'POST', '/api/tags/suggest')
      expect(body).toEqual({
        pairs: [
          { question: Q1, answer: 'Fine' },
          { question: Q2, answer: '' },
          { question: Q3, answer: 'Reading' },
        ],
        tags: [],
      })
      const text = JSON.stringify(body)
      expect(text).not.toContain(SCORE_ANSWER)
      expect(text).not.toContain(LOW.lead_in)
      expect(text).not.toContain(LOW.question)
    })

    it('Save sends every pair with its kind and lead-in', async () => {
      const fetchMock = fakeApi({ [todayPath()]: withScore(LOW) })
      render(<Tonight />)
      await answer('Fine')
      await answer('')
      await answer('')
      await answer(SCORE_ANSWER)
      await screen.findByRole('region', { name: 'Tags' })
      await userEvent.click(screen.getByRole('button', { name: 'Save' }))
      await screen.findByText(/^Saved your entry for/)
      expect((sentBody(fetchMock, 'POST', '/api/entries') as { answers: unknown[] }).answers).toEqual([
        { question: Q1, answer: 'Fine', kind: 'base', lead_in: null },
        { question: Q2, answer: '', kind: 'base', lead_in: null },
        { question: Q3, answer: '', kind: 'base', lead_in: null },
        { ...LOW, answer: SCORE_ANSWER },
      ])
    })

    it('a questions error shows the message and falls back to the 3 usual questions', async () => {
      fakeApi({ 'GET /api/questions': { status: 503, body: { detail: "Couldn't reach the database. Try again." } } })
      render(<Tonight />)
      expect(await screen.findByText("Couldn't reach the database. Try again.")).toBeInTheDocument()
      await toTags()
      for (const q of QUESTIONS) expect(screen.getByText(q)).toBeInTheDocument()
    })
  })

  describe('scores', () => {
    it("shows last night's rings and HRV, with No data for a missing value", async () => {
      fakeApi()
      render(<Tonight />)
      expect(await screen.findByRole('group', { name: 'Sleep: 81' })).toBeInTheDocument()
      expect(screen.getByRole('group', { name: 'Readiness: No data' })).toBeInTheDocument()
      expect(screen.getByRole('group', { name: 'HRV (ms): 52.3' })).toBeInTheDocument()
      expect(screen.queryByText('0')).not.toBeInTheDocument()
      expect(screen.getByText('Last night, Jan 2. From your Oura ring.')).toBeInTheDocument()
    })

    it('labels sample nights as sample', async () => {
      fakeApi({ 'GET /api/nights': { status: 200, body: { ...NIGHTS, source: 'sample' } } })
      render(<Tonight />)
      expect(await screen.findByText('Last night, Jan 2. Sample data. Not real Oura data.')).toBeInTheDocument()
    })

    it("shows the nights error and still asks the questions", async () => {
      fakeApi({ 'GET /api/nights': { status: 503, body: { detail: "Couldn't reach the database. Try again." } } })
      render(<Tonight />)
      expect(await screen.findByText("Couldn't reach the database. Try again.")).toBeInTheDocument()
      expect(await screen.findByLabelText(Q1)).toBeInTheDocument()
    })
  })

  describe('questions', () => {
    it('asks one question at a time and keeps earlier answers above', async () => {
      fakeApi()
      render(<Tonight />)
      expect(await screen.findByLabelText(Q1)).toBeInTheDocument()
      expect(screen.queryByText(Q2)).not.toBeInTheDocument()

      await answer(ANSWER)
      expect(screen.getByLabelText(Q2)).toBeInTheDocument()
      expect(screen.getByText(Q1)).toBeInTheDocument()
      expect(screen.getByText(ANSWER)).toBeInTheDocument()
      expect(screen.queryByText(Q3)).not.toBeInTheDocument()
    })

    it('a blank Next skips the question', async () => {
      fakeApi()
      render(<Tonight />)
      await answer('')
      expect(screen.getByText('Skipped.')).toBeInTheDocument()
      expect(screen.getByLabelText(Q2)).toBeInTheDocument()
    })

    it('Back returns to the previous question with its answer kept', async () => {
      fakeApi()
      render(<Tonight />)
      await answer(ANSWER)
      await userEvent.click(screen.getByRole('button', { name: 'Back' }))
      expect(screen.getByLabelText(Q1)).toHaveValue(ANSWER)
      expect(screen.queryByRole('button', { name: 'Back' })).not.toBeInTheDocument()
    })

    it('after the last question, shows tags and Back returns to it', async () => {
      fakeApi()
      render(<Tonight />)
      await toTags()
      for (const q of QUESTIONS) expect(screen.getByText(q)).toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: 'Back' }))
      expect(screen.getByLabelText(Q3)).toHaveValue('Reading')
    })
  })

  describe('tags', () => {
    it('adds cleaned tags and removes a tag on tap', async () => {
      fakeApi()
      render(<Tonight />)
      await toTags()
      const field = screen.getByLabelText('Add a tag')
      await userEvent.type(field, ' Late Caffeine, stress,STRESS {enter}')
      expect(tagPills()).toEqual(['late caffeine', 'stress'])
      expect(field).toHaveValue('')

      await userEvent.click(screen.getByRole('button', { name: 'Remove late caffeine' }))
      expect(tagPills()).toEqual(['stress'])
    })

    it('hides Suggest tags when off and says so', async () => {
      fakeApi({ 'GET /api/tags/status': { status: 200, body: { on: false } } })
      render(<Tonight />)
      await toTags()
      expect(await screen.findByText(TAGS_OFF)).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Suggest tags' })).not.toBeInTheDocument()
    })

    it('Suggest tags sends only the pairs, merges after typed tags, and names new tags', async () => {
      const fetchMock = fakeApi({
        'POST /api/tags/suggest': {
          status: 200,
          body: { tags: [{ tag: 'stress', is_new: false }, { tag: 'low energy', is_new: false }, { tag: 'espresso', is_new: true }] },
        },
      })
      render(<Tonight />)
      await toTags()
      await userEvent.type(screen.getByLabelText('Add a tag'), 'nap, stress{enter}')
      expect(screen.getByText(PRIVACY_LINE)).toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: 'Suggest tags' }))

      expect(await screen.findByText('New tags: espresso. Swap in an existing tag if one fits.')).toBeInTheDocument()
      expect(tagPills()).toEqual(['nap', 'stress', 'low energy', 'espresso'])
      expect(sentBody(fetchMock, 'POST', '/api/tags/suggest')).toEqual({
        pairs: [
          { question: Q1, answer: ANSWER },
          { question: Q2, answer: '' },
          { question: Q3, answer: 'Reading' },
        ],
        tags: ['nap', 'stress'], // #26: the tags already added go along
      })
    })

    describe('#32 tags after the answers change', () => {
      const CHANGED = 'Your answers changed. Check your tags.'
      const HINT = 'Suggest tags replaces the tags Claude added earlier and keeps the ones you typed.'
      // Each Suggest gets the next reply.
      const replies = (...batches: string[][]) => {
        let call = 0
        return () => ({ status: 200, body: { tags: (batches[call++] ?? []).map((tag) => ({ tag, is_new: false })) } })
      }

      it('Back and a changed answer show the line; Suggest replaces Claude\'s tags and keeps typed ones (AC1, AC2)', async () => {
        const fetchMock = fakeApi({ 'POST /api/tags/suggest': replies(['a lot of caffeine'], ['tea']) })
        render(<Tonight />)
        await toTags()
        await userEvent.type(screen.getByLabelText('Add a tag'), 'reading{enter}')
        await userEvent.click(screen.getByRole('button', { name: 'Suggest tags' }))
        await screen.findByRole('button', { name: 'Remove a lot of caffeine' })
        expect(screen.queryByText(CHANGED, { exact: false })).not.toBeInTheDocument()

        await userEvent.click(screen.getByRole('button', { name: 'Back' }))
        await userEvent.clear(screen.getByLabelText(Q3))
        await userEvent.type(screen.getByLabelText(Q3), 'Tea and a book')
        await userEvent.click(screen.getByRole('button', { name: 'Next' }))
        expect(await screen.findByText(`${CHANGED} ${HINT}`)).toBeInTheDocument()

        await userEvent.click(screen.getByRole('button', { name: 'Suggest tags' }))
        await screen.findByRole('button', { name: 'Remove tea' })
        expect(tagPills()).toEqual(['reading', 'tea'])
        const calls = fetchMock.mock.calls.filter(([p]) => p === '/api/tags/suggest')
        expect(JSON.parse(calls[1][1]?.body as string).tags).toEqual(['reading']) // only the typed tag goes along
        expect(screen.queryByText(CHANGED, { exact: false })).not.toBeInTheDocument()

        await userEvent.click(screen.getByRole('button', { name: 'Save' }))
        await waitForCall(fetchMock, '/api/entries')
        const sent = sentBody(fetchMock, 'POST', '/api/entries') as { tags: string[]; suggested_tags: string[] }
        expect(sent.tags).toEqual(['reading', 'tea'])
        expect(sent.suggested_tags).toEqual(['tea'])
      })

      it('Suggest again with the same answers removes nothing, and both batches are saved as suggested (AC3)', async () => {
        const fetchMock = fakeApi({ 'POST /api/tags/suggest': replies(['a lot of caffeine'], ['stress']) })
        render(<Tonight />)
        await toTags()
        await userEvent.click(screen.getByRole('button', { name: 'Suggest tags' }))
        await screen.findByRole('button', { name: 'Remove a lot of caffeine' })
        await userEvent.click(screen.getByRole('button', { name: 'Suggest tags' }))
        await screen.findByRole('button', { name: 'Remove stress' })
        expect(tagPills()).toEqual(['a lot of caffeine', 'stress'])
        expect(screen.queryByText(CHANGED, { exact: false })).not.toBeInTheDocument()
        await userEvent.click(screen.getByRole('button', { name: 'Save' }))
        await waitForCall(fetchMock, '/api/entries')
        expect((sentBody(fetchMock, 'POST', '/api/entries') as { suggested_tags: string[] }).suggested_tags).toEqual([
          'a lot of caffeine',
          'stress',
        ])
      })
    })

    it('#26: a suggestion that overlaps a tag I added is not added', async () => {
      const fetchMock = fakeApi({
        'POST /api/tags/suggest': {
          status: 200,
          body: { tags: [{ tag: 'caffeine', is_new: true }, { tag: 'low energy', is_new: false }, { tag: 'late caffeine', is_new: false }] },
        },
      })
      render(<Tonight />)
      await toTags()
      await userEvent.type(screen.getByLabelText('Add a tag'), 'less caffeine{enter}')
      await userEvent.click(screen.getByRole('button', { name: 'Suggest tags' }))
      expect(await screen.findByRole('button', { name: 'Remove low energy' })).toBeInTheDocument()
      expect(tagPills()).toEqual(['less caffeine', 'low energy', 'late caffeine']) // "caffeine" dropped; "late caffeine" means something else
      expect(screen.queryByText(/New tags:/)).not.toBeInTheDocument() // the dropped new tag isn't announced
      expect((sentBody(fetchMock, 'POST', '/api/tags/suggest') as { tags: string[] }).tags).toEqual(['less caffeine'])
    })

    it('a suggest error shows the message and keeps the tags', async () => {
      fakeApi({
        'POST /api/tags/suggest': { status: 503, body: { detail: "Couldn't suggest tags right now. Type them instead." } },
      })
      render(<Tonight />)
      await toTags()
      await userEvent.type(screen.getByLabelText('Add a tag'), 'nap{enter}')
      await userEvent.click(screen.getByRole('button', { name: 'Suggest tags' }))
      expect(await screen.findByText("Couldn't suggest tags right now. Type them instead.")).toBeInTheDocument()
      expect(tagPills()).toEqual(['nap'])
    })
  })

  describe('save', () => {
    it('sends all answers, tags, and suggested tags, then clears the form', async () => {
      const fetchMock = fakeApi({
        'POST /api/tags/suggest': { status: 200, body: { tags: [{ tag: 'low energy', is_new: false }] } },
      })
      render(<Tonight />)
      await toTags()
      await userEvent.type(screen.getByLabelText('Add a tag'), 'nap{enter}')
      await userEvent.click(screen.getByRole('button', { name: 'Suggest tags' }))
      await screen.findByRole('button', { name: 'Remove low energy' })
      await userEvent.click(screen.getByRole('button', { name: 'Save' }))

      const today = todayIso()
      const [y, m, d] = today.split('-').map(Number)
      const short = new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
      expect(await screen.findByText(`Saved your entry for ${short}.`)).toBeInTheDocument()
      expect(sentBody(fetchMock, 'POST', '/api/entries')).toEqual({
        entry_date: today,
        answers: [
          { question: Q1, answer: ANSWER, kind: 'base', lead_in: null },
          { question: Q2, answer: '', kind: 'base', lead_in: null },
          { question: Q3, answer: 'Reading', kind: 'base', lead_in: null },
        ],
        tags: ['nap', 'low energy'],
        suggested_tags: ['low energy'],
      })
      expect(screen.getByLabelText(Q1)).toHaveValue('')
      expect(screen.queryByText(ANSWER)).not.toBeInTheDocument()
    })

    it('uses the chosen entry date', async () => {
      const fetchMock = fakeApi()
      render(<Tonight />)
      await toTags()
      const date = screen.getByLabelText('Entry date')
      await userEvent.clear(date)
      await userEvent.type(date, '2000-01-05')
      await userEvent.click(screen.getByRole('button', { name: 'Save' }))
      expect(await screen.findByText('Saved your entry for Jan 5.')).toBeInTheDocument()
      expect((sentBody(fetchMock, 'POST', '/api/entries') as { entry_date: string }).entry_date).toBe('2000-01-05')
    })

    it('a duplicate date shows the message and keeps everything', async () => {
      const detail = 'You already have an entry for this date. Edit it in Past entries.'
      fakeApi({ 'POST /api/entries': { status: 409, body: { detail } } })
      render(<Tonight />)
      await toTags()
      await userEvent.type(screen.getByLabelText('Add a tag'), 'nap{enter}')
      await userEvent.click(screen.getByRole('button', { name: 'Save' }))
      expect(await screen.findByText(detail)).toBeInTheDocument()
      expect(screen.getByText(ANSWER)).toBeInTheDocument()
      expect(tagPills()).toEqual(['nap'])
    })

    it('all blank shows the API message', async () => {
      const detail = 'Answer at least one question to save.'
      fakeApi({ 'POST /api/entries': { status: 400, body: { detail } } })
      render(<Tonight />)
      await toTags('')
      await userEvent.click(screen.getByRole('button', { name: 'Save' }))
      expect(await screen.findByText(detail)).toBeInTheDocument()
    })

    it('never logs answers, tags, or scores', async () => {
      const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) =>
        vi.spyOn(console, m).mockImplementation(() => {}),
      )
      fakeApi({ 'POST /api/entries': { status: 409, body: { detail: 'dup' } } })
      render(<Tonight />)
      await toTags()
      await userEvent.type(screen.getByLabelText('Add a tag'), 'nap{enter}')
      await userEvent.click(screen.getByRole('button', { name: 'Save' }))
      await screen.findByText('dup')
      for (const spy of spies) {
        const logged = JSON.stringify(spy.mock.calls)
        expect(logged).not.toContain(ANSWER)
        expect(logged).not.toContain('nap')
        expect(logged).not.toContain('52.25')
        spy.mockRestore()
      }
    })
  })
})
