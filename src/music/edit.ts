import { tidyLabel } from '@/music/labels'
import { stepForLetter, type Letter } from '@/music/pitch'
import { slurAction, tidySlurs, unslurred } from '@/music/slurs'
import { chainIds, tidyTies, tieAction, untied } from '@/music/ties'
import { BEATS_PER_BAR, MAX_STEP, MIN_STEP, type Duration, type Note } from '@/music/types'

/**
 * Pure editing functions: notes in, notes out. MuseScore-style:
 *
 * - Writing a note OVERWRITES the time it covers. Anything after it stays where it is;
 *   whatever time is left over becomes rests. Bar lines never move, and no note ever
 *   crosses one (only the last, open bar may be short).
 * - A note that would not fit in the rest of its bar is split at the bar line into tied notes (a rest, into rests):
 *   a whole note on beat 3 becomes two tied half notes. Tied notes are one sound; ties are kept true by `tidyTies`.
 * - Delete turns a note into a rest. Only the very last item is really removed.
 *
 * Nothing here touches React or the store; the store wraps these with selection and history.
 */

/** Pitch given to rests that were never a note (B4, the middle line). "0" turns such a rest into a B4. */
export const DEFAULT_STEP = 4

export type IdFactory = () => string

export type NoteSpec = {
  rest: boolean
  step: number
  dur: Duration
}

export type EditResult =
  | { ok: true; notes: Note[]; selectedId: string | null }
  /** `notice` is shown to the teacher; null means "nothing to do", with nothing to say. */
  | { ok: false; notice: string | null }

/** A finished edit. Ties and slurs that no longer make sense (a note turned into a rest, a pitch that moved on its own) are dropped here, for every edit. */
const ok = (notes: Note[], selectedId: string | null): EditResult => ({ ok: true, notes: tidySlurs(tidyTies(notes)), selectedId })
const refuse = (notice: string | null = null): EditResult => ({ ok: false, notice })

/** Beats from the start of the score to the start of notes[index]. */
export function beatsBefore(notes: readonly Note[], index: number): number {
  let beats = 0
  for (let i = 0; i < index && i < notes.length; i++) beats += notes[i].dur
  return beats
}

/** Does a note of this length starting at `startBeat` stay inside its bar? */
export function fitsInBar(startBeat: number, dur: number): boolean {
  const barEnd = (Math.floor(startBeat / BEATS_PER_BAR) + 1) * BEATS_PER_BAR
  return startBeat + dur <= barEnd
}

const REST_SIZES: readonly Duration[] = [4, 2, 1, 0.5]

/**
 * Rests that fill `gap` beats starting at `startBeat`, using the biggest rests that begin
 * on their own beat (a half rest starts on beat 1 or 3, never beat 2).
 */
export function fillWithRests(startBeat: number, gap: number, newId: IdFactory): Note[] {
  const rests: Note[] = []
  let at = startBeat
  let left = gap
  while (left > 0) {
    const dur = REST_SIZES.find((size) => size <= left && at % size === 0) ?? 0.5
    rests.push({ id: newId(), rest: true, step: DEFAULT_STEP, dur })
    at += dur
    left -= dur
  }
  return rests
}

/** Where in a bar a note of this length may begin when we choose the pieces ourselves: a whole on beat 1, a half on 1 or 3, the rest on a beat. */
function startsWell(beatInBar: number, size: Duration): boolean {
  if (size === 4) return beatInBar === 0
  if (size === 2) return beatInBar % 2 === 0
  if (size === 0.5) return true
  return beatInBar % 1 === 0 // dotted half, dotted quarter and quarter start on a beat
}

const NOTE_SIZES: readonly Duration[] = [4, 3, 2, 1.5, 1, 0.5]

/** The bar-line-free stretches `[start, length]` that `dur` beats from `start` are cut into: one when it fits in its bar. */
function stretches(start: number, dur: number): [number, number][] {
  const parts: [number, number][] = []
  const end = start + dur
  let at = start
  while (at < end) {
    const barEnd = (Math.floor(at / BEATS_PER_BAR) + 1) * BEATS_PER_BAR
    const stop = Math.min(end, barEnd)
    parts.push([at, stop - at])
    at = stop
  }
  return parts
}

/** Note lengths that fill one stretch (inside a single bar), the biggest first: 3 beats on beat 2 is one dotted half, on beat 3 a half and a quarter. */
function sizesFor(start: number, length: number): Duration[] {
  const sizes: Duration[] = []
  let at = start
  const end = start + length
  while (at < end) {
    const size = NOTE_SIZES.find((candidate) => at + candidate <= end && startsWell(at % BEATS_PER_BAR, candidate)) ?? 0.5
    sizes.push(size)
    at += size
  }
  return sizes
}

type Placing = NoteSpec & {
  /** Keep this note's identity (used when changing its length): it is the id of the first piece. */
  id?: string
  /** The note being rewritten was tied to the one after it: the last piece stays tied to it. */
  tied?: true
  /** ...and slurred to it: the last piece stays slurred to it. */
  slurred?: true
  /** The label of the note being rewritten: it stays on the first piece. */
  label?: string
}

/** What gets written for `spec` starting at `start`: one note, or (when it crosses a bar line) several, tied for a note and plain for a rest. */
function piecesOf(start: number, spec: Placing, newId: IdFactory): Note[] {
  const parts = stretches(start, spec.dur)
  /** The first piece is the note itself (same id, same label); the others are new. */
  const labelled = (note: Note, k: number): Note => (k === 0 && spec.label !== undefined ? { ...note, label: spec.label } : note)
  if (parts.length > 1 && spec.rest) {
    // Rests are not tied: each bar just gets the rests that fill its part.
    const rests = parts.flatMap(([at, length]) => fillWithRests(at, length, newId))
    return rests.map((rest, k) => labelled(spec.id !== undefined && k === 0 ? { ...rest, id: spec.id } : rest, k))
  }

  const sizes = parts.length === 1 ? [spec.dur] : parts.flatMap(([at, length]) => sizesFor(at, length))
  return sizes.map((dur, k) => {
    const note: Note = labelled({ id: k === 0 ? (spec.id ?? newId()) : newId(), rest: spec.rest, step: spec.step, dur }, k)
    if (spec.rest) return note
    // The pieces are tied to each other; the last one carries on with whatever the note had to what follows it.
    const last = k === sizes.length - 1
    return {
      ...note,
      ...(!last || spec.tied ? { tied: true as const } : {}),
      ...(last && spec.slurred ? { slurred: true as const } : {}),
    }
  })
}

/**
 * Write a note so that it starts where notes[index] starts (index === notes.length appends).
 * A note that runs over a bar line comes out as tied notes. Pass `id` to keep an existing note's identity
 * (used when changing its length). The note to select afterwards is the last piece of a new note (the next
 * note goes after it), or the first piece of one that was being changed.
 */
export function placeAt(
  notes: readonly Note[],
  index: number,
  spec: Placing,
  newId: IdFactory,
): EditResult {
  const at = Math.min(Math.max(index, 0), notes.length)
  const start = beatsBefore(notes, at)

  // Swallow every note that starts before the new one ends.
  const end = start + spec.dur
  let next = at
  let cursor = start
  while (next < notes.length && cursor < end) {
    cursor += notes[next].dur
    next++
  }

  const pieces = piecesOf(start, spec, newId)
  // The last swallowed note may stick out past the new one: what is left becomes rests.
  const leftover = Math.max(0, cursor - end)
  // A new note starts a new sound, so a tie that led into the place it goes is let go. A note being rewritten keeps the one into it.
  const before = notes.slice(0, at)
  if (spec.id === undefined && before.length > 0) before[before.length - 1] = untied(before[before.length - 1])
  return ok(
    [...before, ...pieces, ...fillWithRests(end, leftover, newId), ...notes.slice(next)],
    spec.id ?? pieces[pieces.length - 1].id,
  )
}

/** The pitch to measure "nearest octave" from: the closest real note at or before `fromIndex`. */
function referenceStep(notes: readonly Note[], fromIndex: number): number {
  for (let i = Math.min(fromIndex, notes.length - 1); i >= 0; i--) {
    if (!notes[i].rest) return notes[i].step
  }
  return DEFAULT_STEP
}

/** A–G: write that note right after the selection (or at the end), in the octave nearest the previous note. */
export function insertLetter(
  notes: readonly Note[],
  selectedId: string | null,
  letter: Letter,
  dur: Duration,
  newId: IdFactory,
): EditResult {
  const selected = selectedId === null ? -1 : notes.findIndex((n) => n.id === selectedId)
  const at = selected >= 0 ? selected + 1 : notes.length
  const step = stepForLetter(letter, referenceStep(notes, at - 1))
  return placeAt(notes, at, { rest: false, step, dur }, newId)
}

/** The chosen notes, in score order, as indexes into `notes`. Unknown ids are ignored. */
function indexesOf(notes: readonly Note[], ids: readonly string[]): number[] {
  const chosen = new Set(ids)
  return notes.flatMap((note, i) => (chosen.has(note.id) ? [i] : []))
}

/**
 * Delete: every chosen note becomes a rest of the same length. If the selection reaches the end of the
 * score, the rests it leaves there are removed for real, so the end of the music stays open to write on.
 */
export function deleteNotes(notes: readonly Note[], ids: readonly string[]): EditResult {
  const indexes = indexesOf(notes, ids)
  if (indexes.length === 0) return refuse()

  const chosen = new Set(indexes.map((i) => notes[i].id))
  const reachesEnd = chosen.has(notes[notes.length - 1].id)
  if (!reachesEnd && indexes.every((i) => notes[i].rest)) {
    return refuse('A rest in the middle of the music has to stay: write a note over it instead.')
  }

  // A deleted note leaves a plain rest behind: whatever was written above it goes too.
  const rested = notes.map((note) => (chosen.has(note.id) ? { ...unlabelled(note), rest: true } : note))
  if (!reachesEnd) return ok(rested, notes[indexes[indexes.length - 1]].id)

  // Every chosen item is a rest now: drop the chosen run at the very end.
  let end = rested.length
  while (end > 0 && chosen.has(rested[end - 1].id)) end--
  return ok(rested.slice(0, end), end > 0 ? rested[end - 1].id : null)
}

/**
 * Move the chosen notes up or down by `delta` staff steps (7 = one octave), all by the same amount so the
 * tune keeps its shape. The whole group stops when its highest or lowest note reaches C6 or A3. Rests don't move.
 * Tied notes are one sound, so moving one moves everything tied to it.
 */
export function shiftPitches(notes: readonly Note[], ids: readonly string[], delta: number): EditResult {
  const pitched = indexesOf(notes, ids).filter((i) => !notes[i].rest)
  if (pitched.length === 0) return refuse()

  const together = new Set(pitched.flatMap((i) => chainIds(notes, notes[i].id)))
  const moving = notes.flatMap((note, i) => (together.has(note.id) ? [i] : []))
  const steps = moving.map((i) => notes[i].step)
  const move = Math.min(MAX_STEP - Math.max(...steps), Math.max(MIN_STEP - Math.min(...steps), delta))
  if (move === 0) return refuse()

  const shifted = new Set(moving)
  return ok(
    notes.map((note, i) => (shifted.has(i) ? { ...note, step: note.step + move } : note)),
    notes[pitched[pitched.length - 1]].id,
  )
}

/** Change how long a note is. Longer swallows what follows; shorter leaves rests behind. */
export function setDuration(notes: readonly Note[], id: string, dur: Duration, newId: IdFactory): EditResult {
  const i = notes.findIndex((n) => n.id === id)
  if (i < 0 || notes[i].dur === dur) return refuse()
  const { rest, step, tied, slurred, label } = notes[i]
  return placeAt(notes, i, { id, rest, step, dur, tied, slurred, label }, newId)
}

/**
 * The Tie button: ties each neighbouring pair of the chosen notes, or, when they are all tied already, takes the ties away.
 * Refused unless every pair is two notes of the same pitch (a tie joins a note to itself held longer: other pitches are a slur, which we don't draw).
 */
export function toggleTies(notes: readonly Note[], ids: readonly string[]): EditResult {
  const action = tieAction(notes, ids)
  if (action === null) {
    return refuse(
      ids.length < 2
        ? 'Select two or more notes to tie: click one, then Shift+click another.'
        : 'A tie joins neighbouring notes of the same pitch: rests and different pitches cannot be tied.',
    )
  }
  const chosen = new Set(ids)
  const tied = notes.map((note, i) => {
    const next = notes[i + 1]
    if (next === undefined || !chosen.has(note.id) || !chosen.has(next.id)) return note
    return action === 'tie' ? { ...note, tied: true as const } : untied(note)
  })
  return ok(tied, ids[ids.length - 1])
}

/**
 * "0": turn notes into rests, or rests back into the notes they were. If the choice mixes both, everything
 * becomes a rest; only a choice of nothing but rests turns them back.
 */
export function toggleRests(notes: readonly Note[], ids: readonly string[]): EditResult {
  const indexes = indexesOf(notes, ids)
  if (indexes.length === 0) return refuse()
  const rest = indexes.some((i) => !notes[i].rest)
  const chosen = new Set(indexes)
  return ok(
    notes.map((note, i) => (chosen.has(i) ? { ...note, rest } : note)),
    notes[indexes[indexes.length - 1]].id,
  )
}

/** ← / →: the id of the neighbouring note. With nothing selected, → picks the first and ← the last. */
export function adjacentId(notes: readonly Note[], selectedId: string | null, dir: 1 | -1): string | null {
  if (notes.length === 0) return null
  const i = selectedId === null ? -1 : notes.findIndex((n) => n.id === selectedId)
  if (i < 0) return dir === 1 ? notes[0].id : notes[notes.length - 1].id
  return notes[Math.min(notes.length - 1, Math.max(0, i + dir))].id
}

/**
 * The Slur button: slurs each neighbouring pair of the chosen notes (one slur over the whole run), or, when they are all slurred
 * already, takes the slur away. Any pitches will do, but not rests.
 */
export function toggleSlurs(notes: readonly Note[], ids: readonly string[]): EditResult {
  const action = slurAction(notes, ids)
  if (action === null) {
    return refuse(
      ids.length < 2
        ? 'Select two or more notes to slur: click one, then Shift+click another.'
        : 'A slur goes over notes, not rests: take the rests out of the selection.',
    )
  }
  const chosen = new Set(ids)
  const slurred = notes.map((note, i) => {
    const next = notes[i + 1]
    if (next === undefined || !chosen.has(note.id) || !chosen.has(next.id)) return note
    return action === 'slur' ? { ...note, slurred: true as const } : unslurred(note)
  })
  return ok(slurred, ids[ids.length - 1])
}

const unlabelled = (note: Note): Note => {
  const copy = { ...note }
  delete copy.label
  return copy
}

/**
 * Write a label above a note, or (with nothing left of `text` once tidied) take its label away.
 * Refused, with nothing to say, when it would change nothing.
 */
export function setLabel(notes: readonly Note[], id: string, text: string): EditResult {
  const i = notes.findIndex((note) => note.id === id)
  if (i < 0) return refuse()
  const label = tidyLabel(text)
  if (notes[i].label === label) return refuse()
  return ok(
    notes.map((note, k) => (k !== i ? note : label === undefined ? unlabelled(note) : { ...note, label })),
    id,
  )
}
