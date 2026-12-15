import { MAX_STEP, MIN_STEP } from '@/music/types'

/**
 * The one place that turns a `step` (diatonic steps from E4) into a pitch.
 * Staff.tsx uses `vexKey`; audio.ts will use `frequency`. Don't duplicate this elsewhere.
 * Natural notes only (no accidentals).
 */

const LETTERS = ['c', 'd', 'e', 'f', 'g', 'a', 'b'] as const
/** Semitones above C for each letter in LETTERS. */
const SEMITONES = [0, 2, 4, 5, 7, 9, 11] as const

/** E4 sits at letter index 2 (E) in octave 4. */
const E4_DIATONIC_INDEX = 4 * 7 + 2

/** Steps below this value (B4 = 4, the middle line) get stems up; the rest get stems down. */
const STEM_UP_BELOW_STEP = 4

export type Pitch = {
  letter: 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B'
  octave: number
  /** Display name, e.g. "G4". */
  name: string
  /** VexFlow key, e.g. "g/4". */
  vexKey: string
  /** MIDI note number (C4 = 60, A4 = 69). */
  midi: number
  /** Frequency in Hz (A4 = 440). */
  frequency: number
}

export function stepToPitch(step: number): Pitch {
  const index = E4_DIATONIC_INDEX + step
  const octave = Math.floor(index / 7)
  const letterIndex = ((index % 7) + 7) % 7
  const lower = LETTERS[letterIndex]
  const letter = lower.toUpperCase() as Pitch['letter']
  const midi = 12 * (octave + 1) + SEMITONES[letterIndex]
  return {
    letter,
    octave,
    name: `${letter}${octave}`,
    vexKey: `${lower}/${octave}`,
    midi,
    frequency: 440 * 2 ** ((midi - 69) / 12),
  }
}

export function isStemUp(step: number): boolean {
  return step < STEM_UP_BELOW_STEP
}

export type Letter = Pitch['letter']

/** The step of `letter` that is closest to `nearStep`, kept inside the A3–C6 range. */
export function stepForLetter(letter: Letter, nearStep: number): number {
  const target = (LETTERS as readonly string[]).indexOf(letter.toLowerCase())
  const here = (((E4_DIATONIC_INDEX + nearStep) % 7) + 7) % 7
  let delta = (((target - here) % 7) + 7) % 7 // 0..6 steps up
  if (delta > 3) delta -= 7 // …or fewer steps down: -3..3 is always the nearest one
  let step = nearStep + delta
  while (step > MAX_STEP) step -= 7
  while (step < MIN_STEP) step += 7
  return step
}

/**
 * The step of a pitch name such as "G4" (natural notes only): the inverse of `stepToPitch(step).name`.
 * Null when it is not a name, or is outside A3–C6.
 */
export function stepFromName(name: string): number | null {
  const match = /^([A-G])(\d)$/.exec(name)
  if (match === null) return null
  const step = Number(match[2]) * 7 + (LETTERS as readonly string[]).indexOf(match[1].toLowerCase()) - E4_DIATONIC_INDEX
  return step >= MIN_STEP && step <= MAX_STEP ? step : null
}
