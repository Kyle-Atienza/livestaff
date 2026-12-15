/** The plain lengths, in beats (quarter = 1): eighth, quarter, half, whole. */
export type BaseDuration = 0.5 | 1 | 2 | 4

/**
 * Length of a note in beats: the plain lengths, plus the two that can be dotted in 4/4 (a dot adds half again):
 * dotted quarter (1.5) and dotted half (3). A dotted eighth would need sixteenth notes after it and a dotted whole
 * is longer than a bar, so those do not exist.
 */
export type Duration = BaseDuration | 1.5 | 3

export type Note = {
  id: string
  rest: boolean
  /**
   * Diatonic steps from E4 (bottom treble line) = 0.
   * C4 = -2, G4 = 2, F5 = 8. Ignored when `rest` is true.
   */
  step: number
  dur: Duration
  /**
   * Tied to the NEXT note: the two are one sound, held through both, and the tie is drawn between them.
   * Only ever set (true) on a note that is followed by a note of the same pitch; rests are never tied.
   * Left out, never false, when there is no tie.
   */
  tied?: true
  /**
   * Slurred to the NEXT note: played smoothly (legato) and drawn as one arc. A run of slurred notes is one slur,
   * from its first note to the first one that is not slurred on. Only ever set (true) between two pitched notes;
   * left out, never false.
   */
  slurred?: true
  /**
   * A few characters written above the note (a finger number, a word, a lyric syllable): see music/labels.ts.
   * Left out, never empty, when there is none. Unlike highlights it is part of the song, so it is saved with it.
   */
  label?: string
}

export type Score = {
  title: string
  /** Only 4/4 for now. */
  timeSignature: [4, 4]
  /** 40–200 */
  bpm: number
  /** Sequential, no gaps. Bar lines are derived from the cumulative beats. */
  notes: Note[]
}

export const DURATION_NAMES: Record<Duration, string> = {
  0.5: 'eighth',
  1: 'quarter',
  1.5: 'dotted quarter',
  2: 'half',
  3: 'dotted half',
  4: 'whole',
}

export const BEATS_PER_BAR = 4
export const BARS_PER_SYSTEM = 4

/** Pitch range: A3 to C6, treble clef only. */
export const MIN_STEP = -4
export const MAX_STEP = 12

export const MIN_BPM = 40
export const MAX_BPM = 200
