import { sectionSurvives, type BeatRange } from '@/music/section'
import type { Note } from '@/music/types'

/**
 * Highlights are coloured bands behind stretches of the music, like highlighting text in a word processor: a way for the
 * teacher to point ("this part", "these bars are hard") that every student sees at once. Like the marked section they are
 * described in beats from the start of the score, so a student's screen can draw them without looking anything up, and they
 * belong to the lesson rather than the song: they are not saved, and a different song starts with none.
 * Pure functions, so the rules can be tested without React.
 */

export const HIGHLIGHT_COLORS = ['yellow', 'green', 'pink', 'purple'] as const
export type HighlightColor = (typeof HIGHLIGHT_COLORS)[number]

export const HIGHLIGHT_NAMES: Record<HighlightColor, string> = { yellow: 'Yellow', green: 'Green', pink: 'Pink', purple: 'Purple' }

export const isHighlightColor = (value: unknown): value is HighlightColor => HIGHLIGHT_COLORS.some((color) => color === value)

export type Highlight = BeatRange & { color: HighlightColor }

/** The most highlights a lesson holds: far more than anyone draws, and a bound on what a message may carry. */
export const MAX_HIGHLIGHTS = 200

/** Highlights in order, with touching ones of the same colour joined into one band. */
function tidy(highlights: readonly Highlight[]): Highlight[] {
  const merged: Highlight[] = []
  for (const highlight of [...highlights].sort((a, b) => a.from - b.from)) {
    const last = merged[merged.length - 1]
    if (last !== undefined && last.color === highlight.color && highlight.from <= last.to) {
      merged[merged.length - 1] = { ...last, to: Math.max(last.to, highlight.to) }
    } else {
      merged.push(highlight)
    }
  }
  return merged
}

/** The highlights with `range` cleared of colour: a band that sticks out of it keeps the part outside. */
export function eraseHighlight(highlights: readonly Highlight[], range: BeatRange): Highlight[] {
  return highlights.flatMap((highlight) => {
    if (highlight.to <= range.from || highlight.from >= range.to) return [highlight]
    const kept: Highlight[] = []
    if (highlight.from < range.from) kept.push({ ...highlight, to: range.from })
    if (highlight.to > range.to) kept.push({ ...highlight, from: range.to })
    return kept
  })
}

/** The highlights with `range` painted `color`, over whatever colour was there. */
export function paintHighlight(highlights: readonly Highlight[], range: BeatRange, color: HighlightColor): Highlight[] {
  return tidy([...eraseHighlight(highlights, range), { from: range.from, to: range.to, color }])
}

/**
 * What picking `color` for `range` does: paint it, or (when all of the range is that colour already) take it off again,
 * so the same button turns a highlight on and off.
 */
export function highlightAction(highlights: readonly Highlight[], range: BeatRange, color: HighlightColor): 'paint' | 'clear' {
  return tidy(highlights).some((highlight) => highlight.color === color && highlight.from <= range.from && highlight.to >= range.to)
    ? 'clear'
    : 'paint'
}

/**
 * The highlights that still mark the notes they marked after an edit (see `sectionSurvives`): one that sat on notes that moved,
 * changed length or were written over goes, the others stay. The very same list when nothing goes.
 */
export function highlightsSurvive(before: readonly Note[], after: readonly Note[], highlights: readonly Highlight[]): readonly Highlight[] {
  const kept = highlights.filter((highlight) => sectionSurvives(before, after, highlight))
  return kept.length === highlights.length ? highlights : kept
}
