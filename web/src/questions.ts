// Tonight's questions (issue #22). The API sends them; these are only the fallback for when
// /api/questions fails. They must match `entries.QUESTIONS` exactly (tests/test_questions.py checks).

export type Question = {
  question: string
  lead_in: string | null
  kind: 'base' | 'score'
}

export const BASE_QUESTIONS: Question[] = [
  'How was your energy this afternoon?',
  'When was your last caffeine today?',
  'How did you wind down tonight?',
].map((question) => ({ question, lead_in: null, kind: 'base' }))
