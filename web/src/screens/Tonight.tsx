import { useEffect, useState, type FormEvent } from 'react'
import { ApiError, GENERIC_ERROR, apiGet, apiPost } from '../api'
import { formatShortDate, formatToday, todayIso } from '../dates'
import { BASE_QUESTIONS, FOLLOW_UP_NOTE, WAITING_FOR_FOLLOW_UP, followUpWait, type Question } from '../questions'
import type { Oura } from '../oura'
import { ANSWERS_CHANGED, REPLACE_HINT, cleanTags, dropOverlaps, mergeTags, replaceSuggested } from '../tags'
import { NightSky } from './NightSky'
import type { NightsResponse } from '../nights'
import { OuraBar } from './OuraBar'
import { Scores } from './Scores'

export const TAGS_OFF = 'Tag suggestions are off (no Claude API key).'
export const PRIVACY_LINE =
  "The follow-up question and Suggest tags send only your answers to the three nightly questions and the follow-up, " +
  "those questions, and your tag list to Anthropic's Claude API, never Oura data, your name, or email. " +
  'Anthropic deletes API data within 30 days.'

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

type Load<T> = { state: 'loading' } | { state: 'ok'; data: T } | { state: 'error'; message: string }
type Pair = { question: string; answer: string; kind?: 'follow_up' }
type SavedPair = { question: string; answer: string } & Pick<Question, 'kind' | 'lead_in'>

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

export function Tonight({ oura, onSaved }: { oura: Oura; onSaved?: (message: string) => void }) {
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
  // Every tag a Suggest added (#32), so a later Suggest can replace them and Save can mark them.
  const [claudeTags, setClaudeTags] = useState<string[]>([])
  // The answers the last Suggest used (#32): different answers now mean the tags may be stale.
  const [suggestedFrom, setSuggestedFrom] = useState<string | null>(null)
  const [newTags, setNewTags] = useState<string[]>([])
  const [suggesting, setSuggesting] = useState(false)
  const [suggestError, setSuggestError] = useState('')
  const [entryDate, setEntryDate] = useState(todayIso())
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [saved, setSaved] = useState('')
  // Claude's follow-up (#23), tied to the base answers it was written from.
  const [follow, setFollow] = useState<{ key: string; question: string | null } | null>(null)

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

  // Claude gets only the 3 base questions and their answers: never a score question or its lead-in.
  const basePairs: Pair[] = questions
    .filter((q) => q.kind === 'base')
    .map((q) => ({ question: q.question, answer: answers[q.question] ?? '' }))
  const baseKey = JSON.stringify(basePairs)
  // A follow-up written from different answers is stale: going Back and changing an answer asks again.
  const followFresh = follow !== null && follow.key === baseKey
  const followUp: Question | null =
    followFresh && follow.question ? { question: follow.question, lead_in: null, kind: 'follow_up' } : null
  const skipFollowUp = !tagsOn || basePairs.every((p) => !p.answer.trim())
  const allQuestions = followUp ? [...questions, followUp] : questions
  const waitingForFollowUp = questions.length > 0 && step >= questions.length && !skipFollowUp && !followFresh
  const onTags = questions.length > 0 && step >= allQuestions.length && !waitingForFollowUp

  // After the usual questions (and the score question), ask Claude for one follow-up. Optional:
  // no answer within followUpWait.ms, or an error, goes straight to tags.
  useEffect(() => {
    if (!waitingForFollowUp) return
    let active = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const timedOut = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), followUpWait.ms)
    })
    const asked = apiPost<{ question: string | null }>('/api/questions/follow-up', { pairs: JSON.parse(baseKey) })
      .then((r) => r.question)
      .catch(() => null)
    Promise.race([asked, timedOut]).then((question) => {
      if (active) setFollow({ key: baseKey, question })
    })
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [waitingForFollowUp, baseKey])

  const answerAt = (i: number) => answers[allQuestions[i]?.question] ?? ''
  const savedPairs = (): SavedPair[] =>
    allQuestions.map((q) => ({ question: q.question, answer: answers[q.question] ?? '', kind: q.kind, lead_in: q.lead_in }))
  // Suggest tags may also use the follow-up: Claude wrote it from the base answers only.
  const suggestPairs = (): Pair[] =>
    followUp ? [...basePairs, { question: followUp.question, answer: answers[followUp.question] ?? '', kind: 'follow_up' }] : basePairs

  const answersChanged = suggestedFrom !== null && suggestedFrom !== JSON.stringify(suggestPairs()) && tags.length > 0

  function setAnswer(i: number, text: string) {
    setSaved('')
    const question = allQuestions[i].question
    setAnswers((prev) => ({ ...prev, [question]: text }))
  }

  function next(event: FormEvent) {
    event.preventDefault()
    setStep((s) => Math.min(s + 1, allQuestions.length))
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
    // #32: after the answers change, Claude's earlier tags are replaced, so Claude is told only the typed ones.
    const replacing = answersChanged
    const keep = replacing ? tags.filter((t) => !claudeTags.includes(t)) : tags
    const pairs = suggestPairs()
    try {
      const result = await apiPost<{ tags: { tag: string; is_new: boolean }[] }>('/api/tags/suggest', {
        pairs,
        tags: keep, // #26: Claude won't repeat these or suggest near-duplicates
      })
      const found = dropOverlaps(
        result.tags.map((t) => t.tag),
        keep,
      )
      setTags((prev) => (replacing ? replaceSuggested(prev, claudeTags, found) : mergeTags(prev, found)))
      setClaudeTags((prev) => (replacing ? found : mergeTags(prev, found)))
      setSuggestedFrom(JSON.stringify(pairs))
      setNewTags(result.tags.filter((t) => t.is_new && found.includes(t.tag)).map((t) => t.tag))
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
        suggested_tags: claudeTags.filter((t) => tags.includes(t)),
      })
      const message = `Saved your entry for ${formatShortDate(entryDate)}.`
      setSaved(message)
      setAnswers({})
      setFollow(null)
      setTags([])
      setClaudeTags([])
      setSuggestedFrom(null)
      setNewTags([])
      setSuggestError('')
      setStep(0)
      setEntryDate(todayIso())
      onSaved?.(message) // Tabs opens Patterns (#29)
    } catch (err) {
      setSaveError(message(err)) // nothing is cleared
    } finally {
      setSaving(false)
    }
  }

  const answered = allQuestions.slice(0, onTags ? allQuestions.length : step)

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
            {q.kind === 'follow_up' && <p className="small">{FOLLOW_UP_NOTE}</p>}
            {answerAt(i).trim() ? <p className="a">{answerAt(i)}</p> : <p className="skipped">Skipped.</p>}
          </div>
        ))}

        {waitingForFollowUp && (
          <p className="skipped fade-in" role="status">
            {WAITING_FOR_FOLLOW_UP}
          </p>
        )}

        {step < allQuestions.length && (
          <form className="fade-in" key={step} onSubmit={next}>
            {allQuestions[step].lead_in && (
              <p className="lead-in" id="lead-in">
                {allQuestions[step].lead_in}
              </p>
            )}
            <label className="q" htmlFor="answer">
              {allQuestions[step].question}
            </label>
            {allQuestions[step].kind === 'follow_up' && (
              <p className="small" id="follow-up-note">
                {FOLLOW_UP_NOTE}
              </p>
            )}
            <textarea
              id="answer"
              className="field area"
              value={answerAt(step)}
              onChange={(e) => setAnswer(step, e.target.value)}
              aria-describedby={
                allQuestions[step].lead_in ? 'lead-in' : allQuestions[step].kind === 'follow_up' ? 'follow-up-note' : undefined
              }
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

            {answersChanged && (
              <p className="note" role="status">
                {ANSWERS_CHANGED}
                {tagsOn && claudeTags.some((t) => tags.includes(t)) ? ` ${REPLACE_HINT}` : ''}
              </p>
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
              <button className="button quiet" type="button" onClick={() => setStep(allQuestions.length - 1)}>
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
