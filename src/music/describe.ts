import { layoutScore } from '@/music/layout'
import { stepToPitch } from '@/music/pitch'
import { BEATS_PER_BAR, DURATION_NAMES, type Note } from '@/music/types'

/** Status-bar text for a note, e.g. "G4 quarter note · bar 4, beat 2" or "Quarter rest · bar 6, beat 4". */
export function describeNote(notes: readonly Note[], id: string | null): string | null {
  if (id === null) return null
  const placed = layoutScore(notes)
    .bars.flatMap((bar) => bar.notes)
    .find((p) => p.note.id === id)
  if (!placed) return null

  const { note, startBeat, beatInBar } = placed
  const bar = Math.floor(startBeat / BEATS_PER_BAR) + 1
  const where = `bar ${bar}, beat ${beatInBar + 1}`
  const length = DURATION_NAMES[note.dur]
  const extras = [
    note.tied ? 'tied to the next note' : null,
    note.slurred ? 'slurred to the next note' : null,
    note.label !== undefined ? `label “${note.label}”` : null,
  ]
    .filter((part) => part !== null)
    .map((part) => ` · ${part}`)
    .join('')
  if (note.rest) return `${length[0].toUpperCase()}${length.slice(1)} rest · ${where}${extras}`
  return `${stepToPitch(note.step).name} ${length} note · ${where}${extras}`
}

/**
 * Status-bar text for the selection: one note is described in full; a run is counted and placed,
 * e.g. "6 notes, 1 rest selected · bars 3–4".
 */
export function describeSelection(notes: readonly Note[], ids: readonly string[]): string | null {
  if (ids.length === 0) return null
  if (ids.length === 1) return describeNote(notes, ids[0])

  const chosen = new Set(ids)
  const placed = layoutScore(notes)
    .bars.flatMap((bar) => bar.notes)
    .filter((p) => chosen.has(p.note.id))
  if (placed.length === 0) return null

  const rests = placed.filter((p) => p.note.rest).length
  const pitched = placed.length - rests
  const counts = [
    pitched > 0 ? `${pitched} ${pitched === 1 ? 'note' : 'notes'}` : null,
    rests > 0 ? `${rests} ${rests === 1 ? 'rest' : 'rests'}` : null,
  ].filter((part) => part !== null)

  const barOf = (startBeat: number) => Math.floor(startBeat / BEATS_PER_BAR) + 1
  const first = barOf(placed[0].startBeat)
  const last = barOf(placed[placed.length - 1].startBeat)
  return `${counts.join(', ')} selected · ${first === last ? `bar ${first}` : `bars ${first}–${last}`}`
}
