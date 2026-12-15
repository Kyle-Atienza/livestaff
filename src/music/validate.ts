import { isDuration } from '@/music/duration'
import { MAX_LABEL_LENGTH, tidyLabel } from '@/music/labels'
import { tidySlurs } from '@/music/slurs'
import { tidyTies } from '@/music/ties'
import { MAX_BPM, MAX_STEP, MIN_BPM, MIN_STEP, type Note, type Score } from '@/music/types'

/**
 * Checks a score that arrived over the network. Students receive whatever is sent to the room,
 * so nothing is trusted: a message that is not exactly a valid score is dropped, and the student
 * keeps showing the last good one. The result is rebuilt field by field, so stray extra properties never get through.
 */

/** Far more than a lesson needs; stops a bad message from making a student's tablet draw forever. */
export const MAX_NOTES = 2000
export const MAX_TITLE_LENGTH = 200
const MAX_ID_LENGTH = 64

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function parseNote(value: unknown): Note | null {
  if (!isRecord(value)) return null
  const { id, rest, step, dur, tied, slurred, label } = value
  if (typeof id !== 'string' || id.length === 0 || id.length > MAX_ID_LENGTH) return null
  if (typeof rest !== 'boolean') return null
  if (typeof step !== 'number' || !Number.isInteger(step) || step < MIN_STEP || step > MAX_STEP) return null
  if (typeof dur !== 'number' || !isDuration(dur)) return null
  if (tied !== undefined && typeof tied !== 'boolean') return null
  if (slurred !== undefined && typeof slurred !== 'boolean') return null
  // A label is text: too long (or not text) is not ours. One that is only spaces is no label; the rest is tidied like a typed one.
  if (label !== undefined && (typeof label !== 'string' || label.length > MAX_LABEL_LENGTH)) return null
  const text = label === undefined ? undefined : tidyLabel(label)
  return {
    id,
    rest,
    step,
    dur,
    ...(tied === true ? { tied } : {}),
    ...(slurred === true ? { slurred } : {}),
    ...(text !== undefined ? { label: text } : {}),
  }
}

export function parseScore(value: unknown): Score | null {
  if (!isRecord(value)) return null
  const { title, timeSignature, bpm, notes } = value

  if (typeof title !== 'string' || title.length > MAX_TITLE_LENGTH) return null
  // Only 4/4 exists for now: anything else is a message from a newer app this one cannot draw.
  if (!Array.isArray(timeSignature) || timeSignature[0] !== 4 || timeSignature[1] !== 4) return null
  if (typeof bpm !== 'number' || !Number.isFinite(bpm) || bpm < MIN_BPM || bpm > MAX_BPM) return null
  if (!Array.isArray(notes) || notes.length > MAX_NOTES) return null

  const parsed: Note[] = []
  const seen = new Set<string>()
  for (const item of notes) {
    const note = parseNote(item)
    if (note === null || seen.has(note.id)) return null // malformed, or a duplicate id (would break selection)
    seen.add(note.id)
    parsed.push(note)
  }
  // A tie or slur that points at nothing (an older or buggy teacher screen) would be drawn from a note to thin air: drop it.
  return { title, timeSignature: [4, 4], bpm, notes: tidySlurs(tidyTies(parsed)) }
}
