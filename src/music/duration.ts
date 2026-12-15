import type { BaseDuration, Duration } from '@/music/types'

/**
 * The note lengths and what a dot does to them. Pure, so the editor, the score check and the starter songs
 * all agree on which lengths exist.
 */

/** Every length a note can have, shortest first. */
export const DURATIONS: readonly Duration[] = [0.5, 1, 1.5, 2, 3, 4]

/** The plain lengths, shortest first: the four length buttons. */
export const BASE_DURATIONS: readonly BaseDuration[] = [0.5, 1, 2, 4]

export const isDuration = (value: number): value is Duration => (DURATIONS as readonly number[]).includes(value)

export const isDotted = (dur: Duration): boolean => dur === 1.5 || dur === 3

/** The plain length under a dotted one (dotted quarter → quarter); a plain length is returned as it is. */
export function baseOf(dur: Duration): BaseDuration {
  if (dur === 1.5) return 1
  if (dur === 3) return 2
  return dur
}

/** Can this plain length take a dot? Only quarter and half: a dotted eighth needs sixteenths, a dotted whole is longer than a bar. */
export const canDot = (dur: Duration): boolean => baseOf(dur) === 1 || baseOf(dur) === 2

/** The dotted version of a length (quarter → dotted quarter), or null when it cannot be dotted. A dotted length stays as it is. */
export function dotted(dur: Duration): Duration | null {
  if (isDotted(dur)) return dur
  if (dur === 1) return 1.5
  if (dur === 2) return 3
  return null
}

/** The same length with its dot switched on or off. Null when the dot is asked for on a length that cannot take one. */
export function withDot(dur: Duration, on: boolean): Duration | null {
  return on ? dotted(dur) : baseOf(dur)
}
