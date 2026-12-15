import { layoutScore } from '@/music/layout'
import { stepToPitch } from '@/music/pitch'
import type { BeatRange } from '@/music/section'
import type { Note } from '@/music/types'

/**
 * Pure description of "what plays when". audio.ts turns this into Tone.js events.
 * Everything is in beats, not seconds, so a tempo change just rescales it.
 */

export type PlaybackEvent = {
  /** The note that starts the sound. A run of tied notes is ONE event (struck once, held through all of them) under its first note's id. */
  noteId: string
  rest: boolean
  /** Beats from the start of the plan (the start of the score, or of the section). */
  startBeat: number
  durBeats: number
  /** Hz, or null for a rest (silent, but it still takes time and is highlighted). */
  frequency: number | null
  /** Slurred to the next sound: held right up to it (and a little into it) instead of letting go a moment early. */
  legato: boolean
}

export type PlaybackPlan = {
  events: PlaybackEvent[]
  /** How long the plan runs, in beats: the whole score, or just the section. */
  totalBeats: number
  /** Where the plan starts in the score, in beats: 0, or the start of the section. Add it to a plan beat to find the place on the staff. */
  offsetBeat: number
}

/**
 * The music as events. With a `section`, only the notes that start inside it, moved so the section begins at beat 0
 * (a section is cut off at the end of the score, and a note that would run past its end is shortened to fit).
 */
export function buildPlayback(notes: readonly Note[], section: BeatRange | null = null): PlaybackPlan {
  const layout = layoutScore(notes)
  const from = section === null ? 0 : Math.max(0, section.from)
  const to = section === null ? layout.totalBeats : Math.min(section.to, layout.totalBeats)

  const events: PlaybackEvent[] = []
  for (const { note, startBeat, tiedIn } of layout.bars.flatMap((bar) => bar.notes)) {
    if (startBeat < from || startBeat >= to) continue
    const durBeats = Math.min(note.dur, to - startBeat)
    const held = events[events.length - 1]
    // A note tied from the one before carries on that sound instead of striking again (unless the section began right here).
    if (tiedIn && held !== undefined && held.startBeat + held.durBeats === startBeat - from) {
      held.durBeats += durBeats
      held.legato = note.slurred === true // the sound goes on to the end of the last tied note, so it is that note's slur that counts
      continue
    }
    events.push({
      noteId: note.id,
      rest: note.rest,
      startBeat: startBeat - from,
      durBeats,
      frequency: note.rest ? null : stepToPitch(note.step).frequency,
      legato: note.slurred === true,
    })
  }
  return { events, totalBeats: Math.max(0, to - from), offsetBeat: from }
}

export function beatsToSeconds(beats: number, bpm: number): number {
  return (beats * 60) / bpm
}
