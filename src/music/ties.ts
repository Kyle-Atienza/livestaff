import type { Note } from '@/music/types'

/**
 * Ties: a note with `tied` is tied to the note after it. A tie joins two notes of the same pitch into one sound
 * (held through both), so it only makes sense between neighbouring, pitched notes with the same step.
 * Pure functions; the editor (edit.ts) keeps the rule true after every edit with `tidyTies`.
 */

/** Can `note` be tied to the one after it? Both must be real notes at the same pitch. */
export const canTieTo = (note: Note | undefined, next: Note | undefined): boolean =>
  note !== undefined && next !== undefined && !note.rest && !next.rest && note.step === next.step

/**
 * The same notes with every tie that no longer makes sense taken away: a tie to nothing (the last note),
 * to a rest, from a rest, or to a different pitch. Returns the very same array when nothing had to change.
 */
export function tidyTies(notes: readonly Note[]): Note[] {
  let changed = false
  const tidy = notes.map((note, i) => {
    if (note.tied === undefined || canTieTo(note, notes[i + 1])) return note
    changed = true
    const { tied: _tied, ...untied } = note
    return untied
  })
  return changed ? tidy : (notes as Note[])
}

/** The note without its tie to the next one. */
export function untied(note: Note): Note {
  if (note.tied === undefined) return note
  const { tied: _tied, ...rest } = note
  return rest
}

/** Ids of the whole tied run that `id` belongs to (a lone note is a run of one), in score order. Empty for an unknown id. */
export function chainIds(notes: readonly Note[], id: string): string[] {
  const at = notes.findIndex((note) => note.id === id)
  if (at < 0) return []
  let first = at
  while (first > 0 && notes[first - 1].tied) first--
  let last = at
  while (last < notes.length - 1 && notes[last].tied) last++
  return notes.slice(first, last + 1).map((note) => note.id)
}

/**
 * What the Tie button does for a selection (the ids of a run of notes, in score order):
 * 'tie' when every neighbouring pair can be tied and at least one is not yet; 'untie' when every pair is already tied;
 * null when there is nothing to do: fewer than two notes, or a pair that cannot be tied (a rest, another pitch).
 */
export function tieAction(notes: readonly Note[], ids: readonly string[]): 'tie' | 'untie' | null {
  if (ids.length < 2) return null
  const chosen = new Set(ids)
  let pairs = 0
  let tiedPairs = 0
  for (let i = 0; i + 1 < notes.length; i++) {
    if (!chosen.has(notes[i].id) || !chosen.has(notes[i + 1].id)) continue
    if (!canTieTo(notes[i], notes[i + 1])) return null
    pairs++
    if (notes[i].tied) tiedPairs++
  }
  if (pairs === 0) return null
  return tiedPairs === pairs ? 'untie' : 'tie'
}
