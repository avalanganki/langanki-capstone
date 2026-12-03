// Tonight's questions (issues #22, #27: new wording 2026-12-03). The API sends them; these are only the fallback for when
// /api/questions fails. They must match `entries.QUESTIONS` exactly (tests/test_questions.py checks).

export type Question = {
  question: string
  lead_in: string | null
  kind: 'base' | 'score' | 'follow_up' // follow_up (#23): written by Claude from the 3 base answers
}

export const WAITING_FOR_FOLLOW_UP = 'One more question…'
export const FOLLOW_UP_NOTE = 'Written by Claude from your answers to the three nightly questions.'
/** How long Tonight waits for Claude's follow-up before going straight to tags. Tests shorten it. */
export const followUpWait = { ms: 5000 }

export const BASE_QUESTIONS: Question[] = [
  'How was your energy today?',
  'Did you have caffeine today? When?',
  'What did you do in the last hour before bed?',
].map((question) => ({ question, lead_in: null, kind: 'base' }))
