import { useEffect, useState } from 'react'
import { ApiError, GENERIC_ERROR, apiDelete, apiGet, apiPost, apiPut } from '../api'
import { formatToday } from '../dates'
import { countLine, formatLongDate, isBasePair, isFollowUp, tagsLine, type Entry } from '../entries'
import { ANSWERS_CHANGED, REPLACE_HINT, dropOverlaps, mergeTags, replaceSuggested } from '../tags'
import { NightSky } from './NightSky'
import { SleepCard } from './SleepCard'
import { TagEditor } from './TagEditor'
import { PRIVACY_LINE, TAGS_OFF } from './Tonight'

type Load<T> = { state: 'loading' } | { state: 'ok'; data: T } | { state: 'error'; message: string }
type Mode = 'view' | 'edit' | 'confirm-delete'

export const EMPTY = 'No entries yet. Save one from Tonight.'

function message(err: unknown): string {
  return err instanceof ApiError ? err.message : GENERIC_ERROR
}

/** Past entries (issue #24): list, open, edit, and delete, matching Streamlit's tab. */
export function PastEntries({ active, version = 0 }: { active: boolean; version?: number }) {
  const [list, setList] = useState<Load<Entry[]>>({ state: 'loading' })
  const [tagsOn, setTagsOn] = useState(false)
  const [openId, setOpenId] = useState<number | null>(null)
  const [mode, setMode] = useState<Mode>('view')
  const [flash, setFlash] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  // Edit form
  const [answers, setAnswers] = useState<string[]>([])
  const [tags, setTags] = useState<string[]>([])
  // Tags Claude added (#32): from the saved entry, then from each Suggest in this edit.
  const [claudeTags, setClaudeTags] = useState<string[]>([])
  // The answers the tags were made from: the saved ones, or those of the last Suggest (#32).
  const [tagsFrom, setTagsFrom] = useState('')
  const [newTags, setNewTags] = useState<string[]>([])
  const [suggestError, setSuggestError] = useState('')

  // Reload each time the tab opens, so an entry saved on Tonight shows up.
  useEffect(() => {
    if (!active) return
    let on = true
    apiGet<{ entries: Entry[] }>('/api/entries')
      .then((data) => on && setList({ state: 'ok', data: data.entries }))
      .catch((err: unknown) => on && setList({ state: 'error', message: message(err) }))
    apiGet<{ on: boolean }>('/api/tags/status')
      .then((data) => on && setTagsOn(data.on))
      .catch(() => on && setTagsOn(false))
    return () => {
      on = false
    }
  }, [active, version])

  const entries = list.state === 'ok' ? list.data : []
  const entry = entries.find((e) => e.id === openId)

  function open(id: number) {
    setOpenId(id)
    setMode('view')
    setFlash('')
    setError('')
  }

  function backToList() {
    setOpenId(null)
    setMode('view')
    setError('')
  }

  function startEdit(e: Entry) {
    setAnswers(e.answers.map((a) => a.answer))
    setTags(e.tags)
    setClaudeTags(e.tag_sources.filter((t) => t.source === 'suggested').map((t) => t.tag))
    setTagsFrom(JSON.stringify(e.answers.map((a) => a.answer)))
    setNewTags([])
    setSuggestError('')
    setError('')
    setFlash('')
    setMode('edit')
  }

  function replace(updated: Entry) {
    setList((prev) =>
      prev.state === 'ok' ? { state: 'ok', data: prev.data.map((e) => (e.id === updated.id ? updated : e)) } : prev,
    )
  }

  const answersChanged = mode === 'edit' && tags.length > 0 && JSON.stringify(answers) !== tagsFrom

  async function suggest(e: Entry) {
    // #32: after the answers change, Claude's earlier tags are replaced, so Claude is told only the typed ones.
    const replacing = answersChanged
    const keep = replacing ? tags.filter((t) => !claudeTags.includes(t)) : tags
    setBusy(true)
    setSuggestError('')
    setNewTags([])
    try {
      // The 3 base questions and their answers, plus a follow-up if there is one (#23): never a
      // score question, its lead-in, or scores.
      const pairs = e.answers
        .map((a, i) => ({ a, i }))
        .filter(({ a }) => isBasePair(a) || isFollowUp(a))
        .map(({ a, i }) =>
          isFollowUp(a)
            ? { question: a.question, answer: answers[i] ?? '', kind: 'follow_up' as const }
            : { question: a.question, answer: answers[i] ?? '' },
        )
      // #26: Claude is told the tags already here, and near-duplicates are dropped.
      const result = await apiPost<{ tags: { tag: string; is_new: boolean }[] }>('/api/tags/suggest', { pairs, tags: keep })
      const found = dropOverlaps(
        result.tags.map((t) => t.tag),
        keep,
      )
      setTags((prev) => (replacing ? replaceSuggested(prev, claudeTags, found) : mergeTags(prev, found)))
      setClaudeTags((prev) => (replacing ? found : mergeTags(prev, found)))
      setTagsFrom(JSON.stringify(answers))
      setNewTags(result.tags.filter((t) => t.is_new && found.includes(t.tag)).map((t) => t.tag))
    } catch (err) {
      setSuggestError(message(err)) // tags are kept
    } finally {
      setBusy(false)
    }
  }

  async function saveEdit(e: Entry) {
    setBusy(true)
    setError('')
    try {
      const updated = await apiPut<Entry>(`/api/entries/${e.id}`, {
        answers: e.answers.map((a, i) => ({ question: a.question, answer: answers[i] ?? '' })),
        tags,
        suggested_tags: claudeTags.filter((t) => tags.includes(t)),
      })
      replace(updated)
      setMode('view')
      setFlash(`Updated your entry for ${e.entry_date}.`)
    } catch (err) {
      setError(message(err)) // the edits are kept
    } finally {
      setBusy(false)
    }
  }

  async function confirmDelete(e: Entry) {
    setBusy(true)
    setError('')
    try {
      await apiDelete(`/api/entries/${e.id}`)
      setList((prev) => (prev.state === 'ok' ? { state: 'ok', data: prev.data.filter((x) => x.id !== e.id) } : prev))
      setOpenId(null)
      setMode('view')
      setFlash(`Deleted your entry for ${e.entry_date}.`)
    } catch (err) {
      setError(message(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <NightSky date={formatToday()} title="Past entries" />
      <main className="content">
        {flash && (
          <p className="note fade-in" role="status">
            {flash}
          </p>
        )}
        {list.state === 'error' && (
          <p className="error" role="alert">
            {list.message}
          </p>
        )}

        {list.state === 'ok' && !entry && (
          <>
            {entries.length === 0 ? (
              <p className="skipped">{EMPTY}</p>
            ) : (
              <>
                <p className="small">{countLine(entries.length)}</p>
                <ul className="entry-list">
                  {entries.map((e) => (
                    <li key={e.id}>
                      <button className="entry-row" type="button" onClick={() => open(e.id)}>
                        <span className="entry-date">{formatLongDate(e.entry_date)}</span>
                        <span className="entry-tags">{e.tags.length ? e.tags.join(', ') : 'No tags'}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}

        {entry && mode !== 'edit' && (
          <section className="fade-in entry" aria-label={formatLongDate(entry.entry_date)}>
            <button className="button quiet" type="button" onClick={backToList}>
              Back
            </button>
            <h2 className="entry-title">{formatLongDate(entry.entry_date)}</h2>
            <SleepCard before={entry.night_before} after={entry.next_night} />
            {entry.answers.map((a, i) => (
              <div className="pair" key={i}>
                {a.lead_in && <p className="lead-in small">{a.lead_in}</p>}
                <p className="q">{a.question}</p>
                {a.answer.trim() ? <p className="a">{a.answer}</p> : <p className="skipped">No answer</p>}
              </div>
            ))}
            <p className="entry-line">{tagsLine(entry)}</p>

            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            {mode === 'confirm-delete' ? (
              <div className="confirm">
                <p className="entry-line">
                  Delete your entry for {entry.entry_date}? This can't be undone.
                </p>
                <div className="row">
                  <button className="button" type="button" onClick={() => confirmDelete(entry)} disabled={busy}>
                    Yes, delete
                  </button>
                  <button className="button quiet" type="button" onClick={() => setMode('view')}>
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div className="row">
                <button className="button" type="button" onClick={() => startEdit(entry)}>
                  Edit
                </button>
                <button className="button quiet" type="button" onClick={() => setMode('confirm-delete')}>
                  Delete
                </button>
              </div>
            )}
          </section>
        )}

        {entry && mode === 'edit' && (
          <section className="fade-in entry" aria-label={`Edit ${formatLongDate(entry.entry_date)}`}>
            <p className="entry-line">Date: {formatLongDate(entry.entry_date)}</p>
            {entry.answers.map((a, i) => (
              <div className="pair" key={i}>
                {a.lead_in && <p className="lead-in small">{a.lead_in}</p>}
                <label className="q" htmlFor={`edit-answer-${i}`}>
                  {a.question}
                </label>
                <textarea
                  id={`edit-answer-${i}`}
                  className="field area"
                  rows={3}
                  value={answers[i] ?? ''}
                  onChange={(ev) => {
                    const text = ev.target.value
                    setAnswers((prev) => prev.map((x, j) => (j === i ? text : x)))
                  }}
                />
              </div>
            ))}

            <p className="tags-label">Tags</p>
            {answersChanged && (
              <p className="note" role="status">
                {ANSWERS_CHANGED}
                {tagsOn && claudeTags.some((t) => tags.includes(t)) ? ` ${REPLACE_HINT}` : ''}
              </p>
            )}
            <TagEditor tags={tags} onChange={setTags} />
            {tagsOn ? (
              <>
                <button className="button quiet" type="button" onClick={() => suggest(entry)} disabled={busy}>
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
              <p className="small">{TAGS_OFF}</p>
            )}

            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <div className="row">
              <button className="button quiet" type="button" onClick={() => setMode('view')}>
                Cancel
              </button>
              <button className="button" type="button" onClick={() => saveEdit(entry)} disabled={busy}>
                Save changes
              </button>
            </div>
          </section>
        )}
      </main>
    </>
  )
}
