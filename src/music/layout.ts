import { BARS_PER_SYSTEM, BEATS_PER_BAR, type Note } from '@/music/types'

/** A note together with where it sits in the score. Beats are 0-based. */
export type PlacedNote = {
  note: Note
  /** Position in the notes array. */
  index: number
  /** Beats from the start of the score. */
  startBeat: number
  /** Beats from the start of its bar (0 = beat 1). Eighth notes can land on .5. */
  beatInBar: number
  /** The note just before this one is tied to it (so a tie arrives from the left, maybe from the previous staff line). */
  tiedIn: boolean
  /** The note just before this one is slurred to it (so a slur arrives from the left, maybe from the previous staff line). */
  slurredIn: boolean
}

/** A place where a new note can go: just before the note at `index` (or at the end when index === notes.length). */
export type Slot = {
  index: number
  beatInBar: number
}

export type Bar = {
  /** 0-based bar number across the whole score. */
  index: number
  notes: PlacedNote[]
  /**
   * Where note input can land in this bar: on each existing note, plus, in the last bar,
   * the spot right after the final note. Always at least one in a bar that can be clicked.
   */
  slots: Slot[]
}

/** One staff line: up to `capacity` bars (at most BARS_PER_SYSTEM). */
export type System = {
  /** 0-based line number. */
  index: number
  bars: Bar[]
  /** How many bars a full line holds on this screen. Bars of every line, even a half-empty last one, are drawn at the width this gives. */
  capacity: number
}

export type ScoreLayout = {
  systems: System[]
  /** All bars, flat. Always at least one, and the last one always has room left. */
  bars: Bar[]
  totalBeats: number
}

export function totalBeats(notes: readonly Note[]): number {
  return notes.reduce((sum, n) => sum + n.dur, 0)
}

/**
 * Split notes into bars, then bars into systems of at most `barsPerSystem` bars (never more than BARS_PER_SYSTEM:
 * the teacher always sees 4; a student's screen may fit fewer, see `fitBarsPerSystem` in geometry.ts).
 *
 * - A note belongs to the bar where it *starts*. Keeping notes inside bar lines
 *   is the editor's job (step 4), not the layout's.
 * - The last bar always has room: if the music ends exactly on a bar line (or the
 *   score is empty) an empty bar is added, which wraps to a new system when needed.
 */
export function layoutScore(notes: readonly Note[], barsPerSystem: number = BARS_PER_SYSTEM): ScoreLayout {
  const capacity = Number.isFinite(barsPerSystem) ? Math.min(BARS_PER_SYSTEM, Math.max(1, Math.floor(barsPerSystem))) : BARS_PER_SYSTEM
  const total = totalBeats(notes)
  const barCount = Math.floor(total / BEATS_PER_BAR) + 1

  const bars: Bar[] = Array.from({ length: barCount }, (_, index) => ({ index, notes: [], slots: [] }))

  let startBeat = 0
  notes.forEach((note, index) => {
    const barIndex = Math.floor(startBeat / BEATS_PER_BAR)
    const beatInBar = startBeat - barIndex * BEATS_PER_BAR
    bars[barIndex].notes.push({ note, index, startBeat, beatInBar, tiedIn: index > 0 && notes[index - 1].tied === true,
      slurredIn: index > 0 && notes[index - 1].slurred === true,
    })
    bars[barIndex].slots.push({ index, beatInBar })
    startBeat += note.dur
  })

  // The last bar is always the open one: new notes are appended right after the final note.
  const last = bars[bars.length - 1]
  last.slots.push({ index: notes.length, beatInBar: total - last.index * BEATS_PER_BAR })

  const systems: System[] = []
  for (let i = 0; i < bars.length; i += capacity) {
    systems.push({
      index: systems.length,
      bars: bars.slice(i, i + capacity),
      capacity,
    })
  }

  return { systems, bars, totalBeats: total }
}

/** Which staff line a note is on, or -1 if there is no such note. */
export function systemIndexOf(systems: readonly System[], noteId: string): number {
  return systems.findIndex((system) => system.bars.some((bar) => bar.notes.some((placed) => placed.note.id === noteId)))
}
