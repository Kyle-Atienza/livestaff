import type { Note } from '@/music/types'

/**
 * Slurs: a note with `slurred` is slurred to the note after it. A run of such notes is ONE slur, drawn as an arc from the first
 * note of the run to the note where it ends (the first one not slurred on). Unlike a tie, the notes can be any pitch, and each is
 * still its own sound (played smoothly, not struck once). Rests cannot be slurred: the arc would hang over nothing.
 * Pure functions; the editor (edit.ts) keeps the rule true after every edit with `tidySlurs`.
 */

/** Can `note` be slurred to the one after it? Both must be real notes (any pitch). */
export const canSlurTo = (note: Note | undefined, next: Note | undefined): boolean =>
  note !== undefined && next !== undefined && !note.rest && !next.rest

/**
 * The same notes with every slur that no longer makes sense taken away: one to nothing (the last note), or to or from a rest.
 * Returns the very same array when nothing had to change.
 */
export function tidySlurs(notes: readonly Note[]): Note[] {
  let changed = false
  const tidy = notes.map((note, i) => {
    if (note.slurred === undefined || canSlurTo(note, notes[i + 1])) return note
    changed = true
    const { slurred: _slurred, ...unslurred } = note
    return unslurred
  })
  return changed ? tidy : (notes as Note[])
}

/** The note without its slur to the next one. */
export function unslurred(note: Note): Note {
  if (note.slurred === undefined) return note
  const { slurred: _slurred, ...rest } = note
  return rest
}

/**
 * What the Slur button does for a selection (the ids of a run of notes, in score order):
 * 'slur' when it holds only real notes and some neighbouring pair is not slurred yet; 'unslur' when every pair already is;
 * null when there is nothing to do: fewer than two notes, or a rest among them.
 */
export function slurAction(notes: readonly Note[], ids: readonly string[]): 'slur' | 'unslur' | null {
  if (ids.length < 2) return null
  const chosen = new Set(ids)
  let pairs = 0
  let slurredPairs = 0
  for (let i = 0; i + 1 < notes.length; i++) {
    if (!chosen.has(notes[i].id) || !chosen.has(notes[i + 1].id)) continue
    if (!canSlurTo(notes[i], notes[i + 1])) return null
    pairs++
    if (notes[i].slurred) slurredPairs++
  }
  if (pairs === 0) return null
  return slurredPairs === pairs ? 'unslur' : 'slur'
}
