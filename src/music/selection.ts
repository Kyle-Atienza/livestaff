import type { BeatRange } from '@/music/section'
import type { Note } from '@/music/types'

/**
 * Selection is one unbroken run of the score: from the note it started on (`anchorId`) to the note
 * that Shift+click and Shift+←/→ move (`focusId`). A plain click puts both on the same note.
 * Pure functions, so the rules can be tested without React.
 */

export type SelectionEnds = { anchorId: string | null; focusId: string | null }

/** Ids from the anchor to the focus, inclusive, in score order. Empty when nothing is selected. */
export function rangeIds(notes: readonly Note[], anchorId: string | null, focusId: string | null): string[] {
  if (focusId === null) return []
  const to = notes.findIndex((n) => n.id === focusId)
  if (to < 0) return []
  const from = anchorId === null ? to : notes.findIndex((n) => n.id === anchorId)
  if (from < 0) return [notes[to].id]
  return notes.slice(Math.min(from, to), Math.max(from, to) + 1).map((n) => n.id)
}

/** Ctrl/Cmd+A: the whole score. Null when there is nothing to select. */
export function allRange(notes: readonly Note[]): { anchorId: string; focusId: string } | null {
  if (notes.length === 0) return null
  return { anchorId: notes[0].id, focusId: notes[notes.length - 1].id }
}

/**
 * What stays selected after an edit. `resultId` is the note the edit says to select.
 * If it was already part of the selection, the edit worked on the selection itself (moved it, turned it
 * into rests…), so the whole range stays. Otherwise the edit produced something new (a note just written,
 * the note before a deleted tail), and that single note becomes the selection.
 */
export function selectionAfterEdit(
  before: readonly Note[],
  after: readonly Note[],
  { anchorId, focusId }: SelectionEnds,
  resultId: string | null,
): SelectionEnds {
  const stillThere = (id: string | null) => id !== null && after.some((n) => n.id === id)
  const keep =
    resultId !== null &&
    rangeIds(before, anchorId, focusId).includes(resultId) &&
    stillThere(anchorId) &&
    stillThere(focusId)
  return keep ? { anchorId, focusId } : { anchorId: resultId, focusId: resultId }
}

/** Ids of the notes that start inside a stretch of beats (`from` included, `to` not), in score order: what a highlight or a section is made of. */
export function idsInBeats(notes: readonly Note[], range: BeatRange): string[] {
  const ids: string[] = []
  let beat = 0
  for (const note of notes) {
    if (beat >= range.to) break
    if (beat >= range.from) ids.push(note.id)
    beat += note.dur
  }
  return ids
}
