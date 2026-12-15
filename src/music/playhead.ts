import { beatMs } from '@/music/metronome'
import type { PlaybackPlan } from '@/music/playback'
import type { BeatRange } from '@/music/section'
import { DEFAULT_VOICE, type Voice } from '@/music/voice'

/**
 * Where the music is while it plays, as pure maths from the teacher's `transport` message.
 * Like the metronome, nothing is sent while playing: Play says "beat 0 sounds at `startAt`", and every device
 * works out the position from its own clock. That is also what lets a student who joins mid-song catch up.
 */

export type TransportState = {
  action: 'play' | 'stop'
  /** Teacher's clock, ms: when the music starts (after the count-in, if there is one). */
  startAt: number
  bpm: number
  loop: boolean
  /** Whether students should hear the music (they always see it). */
  sound: boolean
  /** The part of the score being played, or null for all of it. Beat 0 of the music is the start of the section. */
  section: BeatRange | null
  /** The instrument every device plays it on. */
  voice: Voice
  /** Beats of count-in clicks just before `startAt` (0 for none). Every device clicks them on the same grid as the music. */
  countIn: number
}

export const STOPPED: TransportState = {
  action: 'stop',
  startAt: 0,
  bpm: 100,
  loop: false,
  sound: true,
  section: null,
  voice: DEFAULT_VOICE,
  countIn: 0,
}

export type Playhead = {
  /** Beats into the music that is playing (a section counts from its own start: add `offsetBeat` of the plan for the place in the score). */
  beat: number
  /** How many times round the loop (always 0 without loop). */
  iteration: number
}

/** Beats elapsed since the music started, at teacher-time `now`. Negative before it (during the count-in, and the lead-in before that). */
export const elapsedBeats = (transport: TransportState, now: number): number =>
  (now - transport.startAt) / beatMs(transport.bpm)

/** Where the music is now; null when stopped, not started yet, empty, or (without loop) finished. */
export function playheadAt(transport: TransportState, totalBeats: number, now: number): Playhead | null {
  if (transport.action !== 'play' || totalBeats <= 0) return null
  const elapsed = elapsedBeats(transport, now)
  if (elapsed < 0) return null
  if (transport.loop) return { beat: elapsed % totalBeats, iteration: Math.floor(elapsed / totalBeats) }
  return elapsed >= totalBeats ? null : { beat: elapsed, iteration: 0 }
}

/** Playing, not looping, and the end has passed: the teacher's screen then flips back to "Play". */
export const hasFinished = (transport: TransportState, totalBeats: number, now: number): boolean =>
  transport.action === 'play' && !transport.loop && elapsedBeats(transport, now) >= totalBeats

/** The note sounding at `beat` (rests count: they are highlighted too). */
export function noteIdAt(plan: PlaybackPlan, beat: number): string | null {
  for (const event of plan.events) {
    if (beat >= event.startBeat && beat < event.startBeat + event.durBeats) return event.noteId
  }
  return null
}
