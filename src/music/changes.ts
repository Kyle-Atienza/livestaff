import type { Note } from '@/music/types'

/**
 * What differs between two versions of the notes. Used for the "Send 3 changes" button
 * (what students have vs what the teacher has) and the "New!" badge (where to point).
 */

/** A note counts as changed if it is new, or its kind, length, tie, slur, label, or (for real notes) pitch is different. */
function differs(before: Note | undefined, after: Note): boolean {
  if (before === undefined) return true
  if (before.rest !== after.rest || before.dur !== after.dur || before.tied !== after.tied || before.slurred !== after.slurred || before.label !== after.label) return true
  return !after.rest && before.step !== after.step
}

/** How many notes were added, removed or changed. 0 means the two versions look the same. */
export function countChanges(before: readonly Note[], after: readonly Note[]): number {
  const earlier = new Map(before.map((note) => [note.id, note]))
  const later = new Set(after.map((note) => note.id))
  const removed = before.filter((note) => !later.has(note.id)).length
  const changed = after.filter((note) => differs(earlier.get(note.id), note)).length
  return removed + changed
}

/**
 * The first note (in score order) that is new or different, or undefined if nothing was added or changed.
 * Also undefined when the two versions share no note at all: that is a different song (the teacher opened one),
 * not an edit, and pointing at its first note as "New!" would only confuse.
 */
export function changedNoteId(before: readonly Note[], after: readonly Note[]): string | undefined {
  const earlier = new Map(before.map((note) => [note.id, note]))
  if (before.length > 0 && !after.some((note) => earlier.has(note.id))) return undefined
  return after.find((note) => differs(earlier.get(note.id), note))?.id
}
