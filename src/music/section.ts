import { BEATS_PER_BAR, type Note } from '@/music/types'
import { MAX_NOTES } from '@/music/validate'

/**
 * A "section" is a stretch of the music the teacher has marked to practise: it is highlighted on every screen,
 * and Play (with Loop) goes round just that part. It is described in beats from the start of the score, not by
 * note ids, so a student's screen can use it without having to find the teacher's notes.
 */

export type BeatRange = {
  /** Where the section starts, in beats from the start of the score. */
  from: number
  /** Where it ends (not included): always after `from`. */
  to: number
}

/** The most beats a valid section can end at: as long as the longest score (MAX_NOTES whole notes). */
export const MAX_SECTION_BEAT = MAX_NOTES * BEATS_PER_BAR

export const sameRange = (a: BeatRange | null, b: BeatRange | null): boolean =>
  a === b || (a !== null && b !== null && a.from === b.from && a.to === b.to)

/**
 * The beats covered by the notes with these ids, from the start of the first to the end of the last (in score order).
 * Null when none of them is in the score.
 */
export function sectionOfIds(notes: readonly Note[], ids: readonly string[]): BeatRange | null {
  const wanted = new Set(ids)
  let beat = 0
  let from: number | null = null
  let to = 0
  for (const note of notes) {
    if (wanted.has(note.id)) {
      from ??= beat
      to = beat + note.dur
    }
    beat += note.dur
  }
  return from === null ? null : { from, to }
}

/**
 * Does the section still mark the same notes after an edit? Changing a pitch, turning notes into rests, deleting in
 * the middle (which leaves rests), or adding notes after the section all leave it alone: the same notes sit in the
 * same beats. Writing a note over some, changing a length, or inserting before it moves or replaces what is under
 * it, so it no longer marks what the teacher marked. (Only the notes that start before the section's end matter.)
 */
export function sectionSurvives(before: readonly Note[], after: readonly Note[], section: BeatRange): boolean {
  let beat = 0
  for (let i = 0; beat < section.to; i++) {
    if (i >= before.length || i >= after.length) return false
    if (before[i].id !== after[i].id || before[i].dur !== after[i].dur) return false
    beat += before[i].dur
  }
  return true
}

/** "bar 3" or "bars 3–4": where the section is, for the status bar. */
export function describeSection(section: BeatRange): string {
  const first = Math.floor(section.from / BEATS_PER_BAR) + 1
  // `to` is the first beat after the section, so the last bar it touches is the one holding the beat just before it.
  const last = Math.floor((section.to - 1e-9) / BEATS_PER_BAR) + 1
  return first >= last ? `bar ${first}` : `bars ${first}–${last}`
}
