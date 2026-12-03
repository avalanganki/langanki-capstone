import { useState, type FormEvent } from 'react'
import { cleanTags, mergeTags } from '../tags'

/** Tag pills (tap to remove) and an "Add a tag" field. Cleans typed tags like entries.parse_tags. */
export function TagEditor({ tags, onChange }: { tags: string[]; onChange: (tags: string[]) => void }) {
  const [newTag, setNewTag] = useState('')

  function add(event: FormEvent) {
    event.preventDefault()
    onChange(mergeTags(tags, cleanTags(newTag)))
    setNewTag('')
  }

  return (
    <>
      {tags.length > 0 ? (
        <ul className="tags">
          {tags.map((tag) => (
            <li key={tag}>
              <button
                className="tag"
                type="button"
                aria-label={`Remove ${tag}`}
                onClick={() => onChange(tags.filter((t) => t !== tag))}
              >
                {tag} <span aria-hidden="true">×</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="skipped">No tags yet.</p>
      )}
      <form className="row" onSubmit={add}>
        <label className="visually-hidden" htmlFor="edit-new-tag">
          Add a tag
        </label>
        <input
          id="edit-new-tag"
          className="field"
          placeholder="Add a tag"
          value={newTag}
          onChange={(e) => setNewTag(e.target.value)}
        />
        <button className="button quiet" type="submit" disabled={!newTag.trim()}>
          Add
        </button>
      </form>
    </>
  )
}
