/** Same cleaning as entries.parse_tags: split on commas, lowercase, trim, drop blanks and repeats. */
export function cleanTags(text: string): string[] {
  const out: string[] = []
  for (const part of text.split(',')) {
    const tag = part.trim().toLowerCase()
    if (tag && !out.includes(tag)) out.push(tag)
  }
  return out
}

/** True when a tag matches one already added or shares all its words with it, either way (#26, like tagger.overlaps). */
export function overlaps(tag: string, current: string[]): boolean {
  const words = new Set(tag.split(' '))
  return current.some((c) => {
    const other = new Set(c.split(' '))
    return [...words].every((w) => other.has(w)) || [...other].every((w) => words.has(w))
  })
}

/** Suggestions without near-duplicates of the tags already added (#26). The API filters too. */
export function dropOverlaps(suggested: string[], current: string[]): string[] {
  return suggested.filter((t) => !overlaps(t, current))
}

/** Streamlit's merge rule: keep what's there, then add suggestions not already present. */
export function mergeTags(current: string[], suggested: string[]): string[] {
  return [...current, ...suggested.filter((t) => !current.includes(t))]
}
