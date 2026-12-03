import { useEffect, useState, type FormEvent } from 'react'
import { ApiError, GENERIC_ERROR, apiGet, apiPost } from '../api'
import { formatShortDate, formatToday, todayIso } from '../dates'
import { BASE_QUESTIONS, type Question } from '../questions'
import type { Oura } from '../oura'
import { cleanTags, mergeTags } from '../tags'
import { NightSky } from './NightSky'
import type { NightsResponse } from '../nights'
import { OuraBar } from './OuraBar'
import { Scores } from './Scores'

export const TAGS_OFF = 'Tag suggestions are off (no Claude API key).'
export const PRIVACY_LINE =
  "Suggest tags sends only your answers to the three nightly questions, the questions, and your tag list to Anthropic's " +
  'Claude API, never Oura data, your name, or email. Anthropic deletes API data within 30 days.'

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

type Load<T> = { state: 'loading' } | { state: 'ok'; data: T } | { state: 'error'; message: string }
type Pair = { question: string; answer: string }
type SavedPair = Pair & Pick<Question, 'kind' | 'lead_in'>

function message(err: unknown): string {
  return err instanceof ApiError ? err.message : GENERIC_ERROR
}

/** Load on mount, and again when `version` changes. Errors become the API's plain message. */
function useLoad<T>(path: string, version = 0): Load<T> {
  const [load, setLoad] = useState<Load<T>>({ state: 'loading' })
  useEffect(() => {
    let active = true
    apiGet<T>(path)
      .then((data) => active && setLoad({ state: 'ok', data }))
      .catch((err: unknown) => active && setLoad({ state: 'error', message: message(err) }))
    return () => {
      active = false
    }
  }, [path, version])
  return load
}

export function Tonight({ oura }: { oura: Oura }) {
  // Reloads after an Oura refresh, connect, or disconnect (#25).
  const nights = useLoad<NightsResponse>('/api/nights', oura.version)
  const tagsStatus = useLoad<{ on: boolean }>('/api/tags/status')
  const tagsOn = tagsStatus.state === 'ok' && tagsStatus.data.on

  const [questions, setQuestions] = useState<Question[]>([])
  const [questionsError, setQuestionsError] = useState('')
  const [step, setStep] = useState(0)
  // Keyed by question text, so a date change keeps the base answers (#22).
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [tags, setTags] = useState<string[]>([])
  const [newTag, setNewTag] = useState('')
  const [suggested, setSuggested] = useState<string[]>([])
  const [newTags, setNewTags] = useState<string[]>([])
  const [suggesting, setSuggesting] = useState(false)
  const [suggestError, setSuggestError] = useState('')
  const [entryDate, setEntryDate] = useState(todayIso())
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [saved, setSaved] = useState('')

  // The questions follow the entry date: a score question appears on low or great Oura nights (#22).
  useEffect(() => {
    if (!ISO_DATE.test(entryDate)) return
    let active = true
    const show = (next: Question[]) => {
      setQuestions(next)
      // Answers to questions no longer asked are dropped: a score answer stays only if its question does.
      const asked = new Set(next.map((q) => q.question))
      setAnswers((prev) => Object.fromEntries(Object.entries(prev).filter(([q]) => asked.has(q))))
    }
    apiGet<{ questions: Question[] }>(`/api/questions?date=${entryDate}`)
      .then((data) => {
        if (!active) return
        setQuestionsError('')
        show(data.questions)
      })
      .catch((err: unknown) => {
        if (!active) return
        setQuestionsError(message(err))
        show(BASE_QUESTIONS)
      })
    return () => {
      active = false
    }
  }, [entryDate, oura.version])

  const onTags = questions.length > 0 && step >= questions.length
  const answerAt = (i: number) => answers[questions[i]?.question] ?? ''
  const savedPairs = (): SavedPair[] =>
    questions.map((q) => ({ question: q.question, answer: answers[q.question] ?? '', kind: q.kind, lead_in: q.lead_in }))
  // Claude gets only the 3 base questions and their answers: never a score question or its lead-in.
  const basePairs = (): Pair[] =>
    questions.filter((q) => q.kind === 'base').map((q) => ({ question: q.question, answer: answers[q.question] ?? '' }))

  function setAnswer(i: number, text: string) {
    setSaved('')
    const question = questions[i].question
    setAnswers((prev) => ({ ...prev, [question]: text }))
  }

  function next(event: FormEvent) {
    event.preventDefault()
    setStep((s) => Math.min(s + 1, questions.length))
  }

  function addTag(event: FormEvent) {
    event.preventDefault()
    setTags((prev) => mergeTags(prev, cleanTags(newTag)))
    setNewTag('')
  }

  async function suggest() {
    setSuggesting(true)
    setSuggestError('')
    setNewTags([])
    try {
      const result = await apiPost<{ tags: { tag: string; is_new: boolean }[] }>('/api/tags/suggest', {
        pairs: basePairs(),
      })
      const found = result.tags.map((t) => t.tag)
      setTags((prev) => mergeTags(prev, found))
      setSuggested(found)
      setNewTags(result.tags.filter((t) => t.is_new).map((t) => t.tag))
    } catch (err) {
      setSuggestError(message(err)) // existing tags are kept
    } finally {
      setSuggesting(false)
    }
  }

  async function save() {
    setSaving(true)
    setSaveError('')
    try {
      await apiPost('/api/entries', {
        entry_date: entryDate,
        answers: savedPairs(),
        tags,
        suggested_tags: suggested,
      })
      setSaved(`Saved your entry for ${formatShortDate(entryDate)}.`)
      setAnswers({})
      setTags([])
      setSuggested([])
      setNewTags([])
      setSuggestError('')
      setStep(0)
      setEntryDate(todayIso())
    } catch (err) {
      setSaveError(message(err)) // nothing is cleared
    } finally {
      setSaving(false)
    }
  }

  const answered = questions.slice(0, onTags ? questions.length : step)

  return (
    <>
      <NightSky date={formatToday()} title="Tonight" />
      <main className="content">
        {nights.state === 'ok' && <Scores data={nights.data} />}
        <OuraBar oura={oura} hasNights={nights.state === 'ok' && nights.data.nights.length > 0} />
        {nights.state === 'error' && (
          <p className="error" role="alert">
            {nights.message}
          </p>
        )}

        {saved && (
          <p className="note fade-in" role="status">
            {saved}
          </p>
        )}

        <div className="date-field">
          <label htmlFor="entry-date">Entry date</label>
          <input
            id="entry-date"
            className="field"
            type="date"
            value={entryDate}
            max={todayIso()}
            onChange={(e) => setEntryDate(e.target.value)}
          />
        </div>

        {questionsError && (
          <p className="error" role="alert">
            {questionsError}
          </p>
        )}

        {answered.map((q, i) => (
          <div className="pair" key={q.question}>
            {q.lead_in && <p className="lead-in">{q.lead_in}</p>}
            <p className="q">{q.question}</p>
            {answerAt(i).trim() ? <p className="a">{answerAt(i)}</p> : <p className="skipped">Skipped.</p>}
          </div>
        ))}

        {questions.length > 0 && !onTags && (
          <form className="fade-in" key={step} onSubmit={next}>
            {questions[step].lead_in && (
              <p className="lead-in" id="lead-in">
                {questions[step].lead_in}
              </p>
            )}
            <label className="q" htmlFor="answer">
              {questions[step].question}
            </label>
            <textarea
              id="answer"
              className="field area"
              value={answerAt(step)}
              onChange={(e) => setAnswer(step, e.target.value)}
              aria-describedby={questions[step].lead_in ? 'lead-in' : undefined}
              rows={3}
            />
            <div className="row">
              {step > 0 && (
                <button className="button quiet" type="button" onClick={() => setStep(step - 1)}>
                  Back
                </button>
              )}
              <button className="button" type="submit">
                Next
              </button>
            </div>
          </form>
        )}

        {onTags && (
          <section className="fade-in tags-step" aria-label="Tags">
            <p className="tags-label">Tags</p>
            {tags.length > 0 ? (
              <ul className="tags">
                {tags.map((tag) => (
                  <li key={tag}>
                    <button
                      className="tag"
                      type="button"
                      aria-label={`Remove ${tag}`}
                      onClick={() => setTags((prev) => prev.filter((t) => t !== tag))}
                    >
                      {tag} <span aria-hidden="true">×</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="skipped">No tags yet.</p>
            )}

            <form className="row" onSubmit={addTag}>
              <label className="visually-hidden" htmlFor="new-tag">
                Add a tag
              </label>
              <input
                id="new-tag"
                className="field"
                placeholder="Add a tag"
                value={newTag}
                onChange={(e) => setNewTag(e.target.value)}
              />
              <button className="button quiet" type="submit" disabled={!newTag.trim()}>
                Add
              </button>
            </form>

            {tagsOn ? (
              <>
                <button className="button quiet" type="button" onClick={suggest} disabled={suggesting}>
                  Suggest tags
                </button>
                {newTags.length > 0 && (
                  <p className="small">New tags: {newTags.join(', ')}. Swap in an existing tag if one fits.</p>
                )}
                {suggestError && (
                  <p className="error" role="alert">
                    {suggestError}
                  </p>
                )}
                <p className="small">{PRIVACY_LINE}</p>
              </>
            ) : (
              tagsStatus.state !== 'loading' && <p className="small">{TAGS_OFF}</p>
            )}

            {saveError && (
              <p className="error" role="alert">
                {saveError}
              </p>
            )}
            <div className="row">
              <button className="button quiet" type="button" onClick={() => setStep(questions.length - 1)}>
                Back
              </button>
              <button className="button" type="button" onClick={save} disabled={saving || !entryDate}>
                Save
              </button>
            </div>
          </section>
        )}

      </main>
    </>
  )
}
