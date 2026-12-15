import type { TransportState } from '@/music/playhead'

/**
 * The metronome as pure maths. It has no clock of its own: it is a click track that goes with the music, so the
 * clicks and the notes can never drift apart. Play says "the music starts at `startAt`" (music/playhead.ts), and
 * the clicks sit on the same beat grid, one per beat: beat k of the music is at `startAt + k × (60000 / bpm)` ms
 * on the teacher's clock, and the count-in is the beats just before it (at negative k). Every device works out
 * "which click is it now" and "when is the next one" for itself, so nothing is sent per beat.
 */

export const CLICK_SOUNDS = ['click', 'wood', 'beep'] as const
export type ClickSound = (typeof CLICK_SOUNDS)[number]

/** What the "beats per bar" buttons offer. (Independent of the score, which is 4/4.) */
export const BEATS_PER_BAR_CHOICES = [2, 3, 4] as const

/** How many bars of clicks come before the music: none, one or two. */
export const COUNT_IN_CHOICES = [0, 1, 2] as const
export type CountInBars = (typeof COUNT_IN_CHOICES)[number]
export const isCountInBars = (value: unknown): value is CountInBars => COUNT_IN_CHOICES.some((bars) => bars === value)

/** What the count-in buttons say. */
export const COUNT_IN_LABEL: Record<CountInBars, string> = { 0: 'Off', 1: '1 bar', 2: '2 bars' }

export type MetronomeState = {
  /** Click along with the music (the count-in is separate: it clicks even when this is off). */
  on: boolean
  beatsPerBar: number
  /** Bars of clicks before the music starts, each `beatsPerBar` beats long. */
  countInBars: CountInBars
  click: ClickSound
}

export const DEFAULT_METRONOME: MetronomeState = {
  on: false,
  beatsPerBar: 4,
  countInBars: 0,
  click: 'click',
}

export const beatMs = (bpm: number): number => 60000 / bpm

/** How many beats of count-in a Play with these settings starts with. */
export const countInBeats = (metronome: MetronomeState): number => metronome.countInBars * metronome.beatsPerBar

export type Beat = {
  /** A number that is different for every click of one Play, so a screen can tell one click from the next. */
  index: number
  /** Position within the bar: 0 = beat 1. */
  inBar: number
  accent: boolean
  /** A count-in click: the music has not started yet. */
  countIn: boolean
}

/** Beat `index` of a stretch of clicks (the count-in, or one go through the music): beat 1 of every bar is accented. */
export function beatInfo(beatsPerBar: number, index: number, countIn: boolean): Beat {
  const inBar = index % beatsPerBar
  return { index, inBar, accent: inBar === 0, countIn }
}

/** A click to schedule. */
export type Click = Beat & {
  /** Beats from the start of the go-through it belongs to (negative for the count-in, which comes before the first one). */
  beat: number
}

/**
 * The clicks of one go through the music (`iteration` counts from 0, which is the only one with a count-in).
 * Each go through starts its bar count again, so a looped section always comes back round on beat 1.
 * The count-in clicks always sound; the clicks along with the music only when the metronome is on.
 */
export function clicksOfIteration(
  transport: Pick<TransportState, 'countIn'>,
  metronome: Pick<MetronomeState, 'on' | 'beatsPerBar'>,
  totalBeats: number,
  iteration: number,
): Click[] {
  const clicks: Click[] = []
  if (iteration === 0) {
    for (let c = 0; c < transport.countIn; c++) {
      clicks.push({ ...beatInfo(metronome.beatsPerBar, c, true), beat: c - transport.countIn })
    }
  }
  if (metronome.on) {
    const base = transport.countIn + iteration * Math.ceil(totalBeats)
    for (let b = 0; b < Math.ceil(totalBeats); b++) {
      clicks.push({ ...beatInfo(metronome.beatsPerBar, b, false), index: base + b, beat: b })
    }
  }
  return clicks
}

/**
 * The click sounding at teacher-time `now`, or null when there is none: not playing, before the count-in begins,
 * past the end, or in the music with the metronome off. Same grid as `clicksOfIteration`, so what is lit is what is heard.
 */
export function clickAt(
  transport: TransportState,
  metronome: Pick<MetronomeState, 'on' | 'beatsPerBar'>,
  totalBeats: number,
  now: number,
): Beat | null {
  if (transport.action !== 'play' || totalBeats <= 0) return null
  const elapsed = (now - transport.startAt) / beatMs(transport.bpm)
  if (elapsed < -transport.countIn) return null
  if (elapsed < 0) return beatInfo(metronome.beatsPerBar, Math.floor(elapsed + transport.countIn), true)
  if (!metronome.on) return null
  if (!transport.loop && elapsed >= totalBeats) return null
  const iteration = transport.loop ? Math.floor(elapsed / totalBeats) : 0
  const inside = transport.loop ? elapsed % totalBeats : elapsed
  const b = Math.floor(inside)
  return { ...beatInfo(metronome.beatsPerBar, b, false), index: transport.countIn + iteration * Math.ceil(totalBeats) + b }
}
