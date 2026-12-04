import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { QUESTIONS, QUESTION_LIST, fakeApi, sentBody } from '../test/fakeApi'
import { fakeSession, resetSupabase } from '../test/supabaseMock'

vi.mock('../supabase', () => import('../test/supabaseMock'))

const { Tabs } = await import('./Tabs')
const { PRIVACY_LINE } = await import('./Tonight')
const { FOLLOW_UP_NOTE, WAITING_FOR_FOLLOW_UP, followUpWait } = await import('../questions')
const { todayIso } = await import('../dates')

const [Q1, Q2, Q3] = QUESTIONS
const FOLLOW = 'How long was the run?' // synthetic
const ANSWER = 'Drained after a long run' // synthetic
const SCORE = { question: 'How did your body feel today?', lead_in: 'Your readiness was low this morning.', kind: 'score' }
const withFollowUp = (question: string | null = FOLLOW) => ({ status: 200, body: { question } })

async function answer(text: string) {
  const box = await screen.findByRole('textbox', { name: /\?$/ })
  if (text) await userEvent.type(box, text)
  await userEvent.click(screen.getByRole('button', { name: 'Next' }))
}

async function answerBase(first = ANSWER) {
  await answer(first)
  await answer('')
  await answer('Reading')
}

function calls(fetchMock: ReturnType<typeof fakeApi>) {
  return fetchMock.mock.calls.filter(([p]) => p === '/api/questions/follow-up')
}

describe('Claude follow-up (#23)', () => {
  const wait = followUpWait.ms
  beforeEach(() => {
    resetSupabase(fakeSession)
    window.history.replaceState(null, '', '/')
  })
  afterEach(() => {
    followUpWait.ms = wait
    vi.unstubAllGlobals()
  })

  it('appears after the usual questions, marked as written by Claude, and can be answered', async () => {
    const fetchMock = fakeApi({ 'POST /api/questions/follow-up': withFollowUp() })
    render(<Tabs />)
    await answerBase()
    const box = await screen.findByLabelText(FOLLOW)
    expect(box).toHaveAccessibleDescription(FOLLOW_UP_NOTE)
    await userEvent.type(box, 'About 40 minutes')
    await userEvent.click(screen.getByRole('button', { name: 'Next' }))
    await screen.findByRole('region', { name: 'Tags' })
    expect(screen.getByText('About 40 minutes')).toBeInTheDocument()
    expect(screen.getByText(FOLLOW_UP_NOTE)).toBeInTheDocument()
    expect(calls(fetchMock)).toHaveLength(1)
  })

  it('shows "One more question…" while it waits', async () => {
    let release: (r: { status: number; body: unknown }) => void = () => {}
    fakeApi({ 'POST /api/questions/follow-up': () => new Promise((resolve) => (release = resolve)) })
    render(<Tabs />)
    await answerBase()
    expect(await screen.findByText(WAITING_FOR_FOLLOW_UP)).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Tags' })).not.toBeInTheDocument()
    release(withFollowUp())
    expect(await screen.findByLabelText(FOLLOW)).toBeInTheDocument()
    expect(screen.queryByText(WAITING_FOR_FOLLOW_UP)).not.toBeInTheDocument()
  })

  it('no follow-up goes straight to tags', async () => {
    fakeApi({ 'POST /api/questions/follow-up': withFollowUp(null) })
    render(<Tabs />)
    await answerBase()
    expect(await screen.findByRole('region', { name: 'Tags' })).toBeInTheDocument()
    expect(screen.queryByText(FOLLOW_UP_NOTE)).not.toBeInTheDocument()
  })

  it('sends only the 3 usual pairs: never the score question, its lead-in, or its answer', async () => {
    const fetchMock = fakeApi({
      [`GET /api/questions?date=${todayIso()}`]: { status: 200, body: { questions: [...QUESTION_LIST, SCORE] } },
      'POST /api/questions/follow-up': withFollowUp(),
    })
    render(<Tabs />)
    await answerBase()
    await answer('Stiff legs') // the score question
    await screen.findByLabelText(FOLLOW)
    const body = sentBody(fetchMock, 'POST', '/api/questions/follow-up')
    expect(body).toEqual({
      pairs: [
        { question: Q1, answer: ANSWER },
        { question: Q2, answer: '' },
        { question: Q3, answer: 'Reading' },
      ],
    })
    const text = JSON.stringify(body)
    expect(text).not.toContain('Stiff legs')
    expect(text).not.toContain(SCORE.lead_in)
    expect(text).not.toContain(SCORE.question)
  })

  it('a timeout goes to tags and Save still works', async () => {
    followUpWait.ms = 50
    const fetchMock = fakeApi({ 'POST /api/questions/follow-up': () => new Promise(() => {}) })
    render(<Tabs />)
    await answerBase()
    expect(await screen.findByRole('region', { name: 'Tags' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findAllByText(/^Saved your entry for/) // shown on Tonight and on Patterns (#29)
    expect((sentBody(fetchMock, 'POST', '/api/entries') as { answers: unknown[] }).answers).toHaveLength(3)
  })

  it('an error goes to tags and Save still works', async () => {
    fakeApi({ 'POST /api/questions/follow-up': { status: 500, body: { detail: 'boom' } } })
    render(<Tabs />)
    await answerBase()
    expect(await screen.findByRole('region', { name: 'Tags' })).toBeInTheDocument()
    expect(screen.queryByText('boom')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect((await screen.findAllByText(/^Saved your entry for/)).length).toBeGreaterThan(0)
  })

  it('is not asked for when Claude is off', async () => {
    const fetchMock = fakeApi({ 'GET /api/tags/status': { status: 200, body: { on: false } } })
    render(<Tabs />)
    await answerBase()
    expect(await screen.findByRole('region', { name: 'Tags' })).toBeInTheDocument()
    expect(calls(fetchMock)).toHaveLength(0)
  })

  it('is not asked for when every usual answer is blank', async () => {
    const fetchMock = fakeApi()
    render(<Tabs />)
    await answer('')
    await answer('')
    await answer('')
    expect(await screen.findByRole('region', { name: 'Tags' })).toBeInTheDocument()
    expect(calls(fetchMock)).toHaveLength(0)
  })

  it('going Back and changing an answer asks again; going Back without changes does not', async () => {
    const fetchMock = fakeApi({ 'POST /api/questions/follow-up': withFollowUp() })
    render(<Tabs />)
    await answerBase()
    await screen.findByLabelText(FOLLOW)
    await userEvent.click(screen.getByRole('button', { name: 'Back' })) // to Q3, unchanged
    await answer('')
    await screen.findByLabelText(FOLLOW)
    expect(calls(fetchMock)).toHaveLength(1)

    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    await userEvent.type(screen.getByLabelText(Q3), ' and stretched')
    await userEvent.click(screen.getByRole('button', { name: 'Next' }))
    await screen.findByLabelText(FOLLOW)
    expect(calls(fetchMock)).toHaveLength(2)
    const second = JSON.parse(String(calls(fetchMock)[1][1]?.body))
    expect(second.pairs[2]).toEqual({ question: Q3, answer: 'Reading and stretched' })
  })

  it('Save stores the follow-up with kind follow_up, and Suggest tags may use it', async () => {
    const fetchMock = fakeApi({ 'POST /api/questions/follow-up': withFollowUp() })
    render(<Tabs />)
    await answerBase()
    await userEvent.type(await screen.findByLabelText(FOLLOW), 'About 40 minutes')
    await userEvent.click(screen.getByRole('button', { name: 'Next' }))
    await screen.findByRole('region', { name: 'Tags' })
    expect(screen.getByText(PRIVACY_LINE)).toBeInTheDocument()
    expect(PRIVACY_LINE).toContain('the follow-up')
    await userEvent.click(screen.getByRole('button', { name: 'Suggest tags' }))
    await vi.waitFor(() => expect(sentBody(fetchMock, 'POST', '/api/tags/suggest')).toBeDefined())
    expect((sentBody(fetchMock, 'POST', '/api/tags/suggest') as { pairs: unknown[] }).pairs).toEqual([
      { question: Q1, answer: ANSWER },
      { question: Q2, answer: '' },
      { question: Q3, answer: 'Reading' },
      { question: FOLLOW, answer: 'About 40 minutes', kind: 'follow_up' },
    ])
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findAllByText(/^Saved your entry for/) // shown on Tonight and on Patterns (#29)
    const saved = sentBody(fetchMock, 'POST', '/api/entries') as { answers: unknown[] }
    expect(saved.answers[3]).toEqual({ question: FOLLOW, answer: 'About 40 minutes', kind: 'follow_up', lead_in: null })
  })
})
