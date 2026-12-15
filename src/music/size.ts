import { studentScale } from '@/music/geometry'

/**
 * How big the notation is on a student's screen. The student picks a size; it is not a zoom: the staff is
 * drawn at that size and the music re-wraps to fit (fewer bars per line when bigger, see fitBarsPerSystem).
 * A size is a multiple of what the screen would get on its own (`studentScale`), so "100%" suits whatever device it is.
 */

/** The sizes the − and + buttons step through. */
export const SIZE_STEPS = [0.6, 0.8, 1, 1.25, 1.5, 1.75, 2] as const

export const DEFAULT_SIZE = 1

/** However big the screen and the setting, the staff is drawn between these multiples of its natural size. */
const MIN_SCALE = 0.5
const MAX_SCALE = 3

const nearestIndex = (size: number): number =>
  SIZE_STEPS.reduce((best, step, i) => (Math.abs(step - size) < Math.abs(SIZE_STEPS[best] - size) ? i : best), 0)

/** One step bigger (`1`) or smaller (`-1`). Stays put at either end. */
export function stepSize(size: number, direction: 1 | -1): number {
  return SIZE_STEPS[Math.min(SIZE_STEPS.length - 1, Math.max(0, nearestIndex(size) + direction))]
}

export const canStep = (size: number, direction: 1 | -1): boolean => stepSize(size, direction) !== SIZE_STEPS[nearestIndex(size)]

/** How much the staff is enlarged on a screen `width` px wide at this size. */
export const effectiveScale = (size: number, width: number): number =>
  Math.min(MAX_SCALE, Math.max(MIN_SCALE, studentScale(width) * size))

/** A saved size read back from storage: only one of the real steps counts, anything else is the default. */
export function parseSize(raw: string | null): number {
  const value = Number(raw)
  return raw !== null && SIZE_STEPS.some((step) => step === value) ? value : DEFAULT_SIZE
}
