import type { Slot, System } from '@/music/layout'
import { stepToPitch, type Letter } from '@/music/pitch'
import type { BeatRange } from '@/music/section'
import { BARS_PER_SYSTEM, BEATS_PER_BAR, MAX_STEP, MIN_STEP } from '@/music/types'

/**
 * Where things are on screen, as pure functions: Staff.tsx draws with these, and click
 * handling reads positions back with them, so the two can never disagree.
 * All numbers are pixels inside one system's box (top-left = 0, 0).
 */

/** VexFlow's default stave box: 40px above the top line, 40px of lines, 40px below. */
export const SYSTEM_HEIGHT = 120
/** y of the bottom staff line (E4, step 0). */
export const BOTTOM_LINE_Y = 80
/** Each diatonic step moves a note by half a line gap. */
export const STEP_PX = 5
/** Width of a notehead. A note's x is its left edge. */
export const HEAD_WIDTH = 11

const MARGIN = 2 // keeps the outer bar lines from being clipped by the SVG edge
const CLEF_WIDTH = 50
const TIME_SIGNATURE_WIDTH = 30
const NOTE_PADDING_LEFT = 10 // between the clef (or bar line) and beat 1
const NOTE_PADDING_RIGHT = 14 // between the last beat and the bar line

export function stepToY(step: number): number {
  return BOTTOM_LINE_Y - step * STEP_PX
}

/** The step nearest to a y position, limited to the playable range A3–C6. */
export function yToStep(y: number): number {
  const step = Math.round((BOTTOM_LINE_Y - y) / STEP_PX)
  return Math.min(MAX_STEP, Math.max(MIN_STEP, step))
}

/** Narrowest a bar may get (px, before any enlarging) before a line takes fewer bars: the seed score at 560 px wide is the tightest we ship. */
export const MIN_BAR_WIDTH = 116
/** Widest a bar is drawn: past this a line stops filling the screen, so a smaller notation really takes less room. */
export const MAX_BAR_WIDTH = 240

/** Width taken by everything in a line that is not a bar: both edges, the clef and the time signature (line 1, the widest). */
const LINE_EXTRAS = 2 * MARGIN + CLEF_WIDTH + TIME_SIGNATURE_WIDTH

/**
 * How many bars fit in a line `width` px wide without squeezing any below MIN_BAR_WIDTH: 1 to 4.
 * It depends only on the width (not on the music), so line breaks do not jump around while the teacher edits.
 */
export function fitBarsPerSystem(width: number): number {
  const room = Number.isFinite(width) ? width - LINE_EXTRAS : 0
  return Math.min(BARS_PER_SYSTEM, Math.max(1, Math.floor(room / MIN_BAR_WIDTH)))
}

/** How wide a line of `capacity` bars is drawn in a space `width` px wide: all of it, unless that would stretch bars past MAX_BAR_WIDTH. */
export const lineWidthFor = (width: number, capacity: number): number => Math.min(width, LINE_EXTRAS + capacity * MAX_BAR_WIDTH)

export type BarRect = {
  /** Left edge of the bar (its stave). */
  x: number
  width: number
  /** x of beat 1, and of the end of beat 4: notes are spaced evenly in time between these. */
  noteStart: number
  noteEnd: number
}

/**
 * Bar boxes for one system of `barCount` bars (a full line holds `capacity`) in `width` px. The first bar of a line also holds the
 * clef (and the time signature on the very first line). Every bar is the same width, so a half-empty
 * last line lines up with the lines above it. Edges are whole pixels so bar lines stay crisp.
 */
export function systemBars(
  width: number,
  systemIndex: number,
  barCount: number,
  capacity: number = BARS_PER_SYSTEM,
): BarRect[] {
  const leading = systemIndex === 0 ? CLEF_WIDTH + TIME_SIGNATURE_WIDTH : CLEF_WIDTH
  const barWidth = (width - 2 * MARGIN - leading) / capacity
  const edge = (i: number) => (i === 0 ? MARGIN : Math.round(MARGIN + leading + i * barWidth))

  return Array.from({ length: barCount }, (_, i) => {
    const x = edge(i)
    return {
      x,
      width: edge(i + 1) - x,
      noteStart: x + (i === 0 ? leading : 0) + NOTE_PADDING_LEFT,
      noteEnd: edge(i + 1) - NOTE_PADDING_RIGHT,
    }
  })
}

/** Left edge x for a note that starts `beat` beats into the bar. Time is spaced evenly. */
export function beatToX(rect: BarRect, beat: number): number {
  return rect.noteStart + (beat / BEATS_PER_BAR) * (rect.noteEnd - rect.noteStart)
}

export function xToBeat(rect: BarRect, x: number): number {
  return ((x - rect.noteStart) / (rect.noteEnd - rect.noteStart)) * BEATS_PER_BAR
}

export type Hit = {
  slot: Slot
  /** Global bar number the slot is in. */
  barIndex: number
  /** x of the slot (a note placed here has its left edge there). */
  x: number
  /** Pitch under the pointer. */
  step: number
}

/**
 * Where would a note go if you clicked at (x, y) on this system? Picks the bar under x, then the
 * closest slot in time. Clicking right of the last note in the open bar lands on "append".
 */
export function hitTest(system: System, width: number, x: number, y: number): Hit | null {
  const rects = systemBars(width, system.index, system.bars.length, system.capacity)
  let b = rects.findIndex((r) => x < r.x + r.width)
  if (b < 0) b = rects.length - 1
  const bar = system.bars[b]
  const rect = rects[b]
  if (bar.slots.length === 0) return null

  // The pointer is over the middle of the notehead, but a note's x is its left edge.
  const beat = xToBeat(rect, x - HEAD_WIDTH / 2)
  let slot = bar.slots[0]
  for (const candidate of bar.slots) {
    if (Math.abs(candidate.beatInBar - beat) < Math.abs(slot.beatInBar - beat)) slot = candidate
  }
  return { slot, barIndex: bar.index, x: beatToX(rect, slot.beatInBar), step: yToStep(y) }
}

/** A rest hangs on the middle line, and is highlighted and labelled from there. */
const REST_STEP = 4

/** Extra height under a staff line for the row of letter-name circles (student screen, when note names are on). */
export const NAME_ROW_HEIGHT = 34

/** Where one note sits on screen, for the things drawn around the staff: letter circles and the "New!" badge. */
export type NotePosition = {
  id: string
  rest: boolean
  /** The note's letter (C, D, E…), null for a rest. */
  letter: Letter | null
  /** The text written above the note (see music/labels.ts), or null. */
  label: string | null
  /** x of the middle of the notehead. */
  x: number
  /** y of the middle of the notehead. */
  y: number
  /** How far it is to the next note in the same line (Infinity for the last): the most a label under this note can be wide. */
  room: number
}

/** Every note of a system, positioned exactly where Staff.tsx draws it. */
export function notePositions(system: System, width: number): NotePosition[] {
  const rects = systemBars(width, system.index, system.bars.length, system.capacity)
  const positions = system.bars.flatMap((bar, i) =>
    bar.notes.map(({ note, beatInBar }) => ({
      id: note.id,
      rest: note.rest,
      letter: note.rest ? null : stepToPitch(note.step).letter,
      label: note.label ?? null,
      x: beatToX(rects[i], beatInBar) + HEAD_WIDTH / 2,
      y: stepToY(note.rest ? REST_STEP : note.step),
      room: Infinity,
    })),
  )
  return positions.map((position, i) => (i + 1 < positions.length ? { ...position, room: positions[i + 1].x - position.x } : position))
}

/** y of the top of a note's label: a row above the staff, clear of everything but the very highest notes (C6). */
export const LABEL_TOP = 4
/** Height of a label's line (Tailwind `leading-4`). */
export const LABEL_HEIGHT = 16

/** The narrowest a label is cut down to: room for an ellipsis and a character or so. */
const LABEL_MIN_WIDTH = 14

/**
 * How wide each label may be (px), by note id. A label is centred on its note and may spread until it would meet the
 * next label, so a note whose neighbours have no label has all that room, while two labelled notes side by side share the
 * gap between them. The first and last label of a line may reach the edges of the line. A label wider than this is cut
 * off with an ellipsis, so it can never run into another.
 */
export function labelWidths(positions: readonly NotePosition[], lineWidth: number): Map<string, number> {
  const labelled = positions.filter((position) => position.label !== null)
  return new Map(
    labelled.map((position, i) => {
      const left = i === 0 ? 0 : (labelled[i - 1].x + position.x) / 2
      const right = i === labelled.length - 1 ? lineWidth : (position.x + labelled[i + 1].x) / 2
      // Rounded up, with no gutter (the letters have their own side bearings): a label a fraction of a pixel too wide would lose its last letter to an ellipsis.
      return [position.id, Math.max(LABEL_MIN_WIDTH, Math.ceil(2 * Math.min(position.x - left, right - position.x)))]
    }),
  )
}

/**
 * The note nearest to `x` on one line, for dragging across the music: the pointer may be anywhere (over a note, between
 * two, before the first, past the last). A line with no notes (the open last bar on a line of its own) has none of its own,
 * so the answer is the last note before it. Null when there is no note at all.
 */
export function nearestNoteId(systems: readonly System[], width: number, systemIndex: number, x: number): string | null {
  for (let i = Math.min(systemIndex, systems.length - 1); i >= 0; i--) {
    const positions = notePositions(systems[i], width)
    if (positions.length === 0) continue
    if (i < systemIndex) return positions[positions.length - 1].id
    return positions.reduce((nearest, position) => (Math.abs(position.x - x) < Math.abs(nearest.x - x) ? position : nearest)).id
  }
  return null
}

/** Widest a letter circle gets, and the narrowest it is squeezed to when notes sit close together (px, before any enlarging). */
const NAME_MAX = 28
const NAME_MIN = 16

/**
 * One diameter for every letter circle on a line, so they look even: as wide as the tightest pair of notes allows
 * (leaving a 2 px gap), but never bigger than NAME_MAX or smaller than NAME_MIN.
 */
export function nameCircleSize(positions: readonly NotePosition[]): number {
  const tightest = positions.reduce((least, { room }) => Math.min(least, room), Infinity)
  return Math.round(Math.min(NAME_MAX, Math.max(NAME_MIN, tightest - 2)))
}

/** Height of one staff line's box, with or without the row of letter circles under it. */
export const systemHeight = (showNames: boolean): number => SYSTEM_HEIGHT + (showNames ? NAME_ROW_HEIGHT : 0)

/** Space between staff lines, in px (Tailwind `gap-2`). */
export const SYSTEM_GAP = 8

/** Height of `count` staff lines stacked with gaps. */
export const stackHeight = (count: number, showNames: boolean): number =>
  count * systemHeight(showNames) + Math.max(0, count - 1) * SYSTEM_GAP

/** Narrowest screen the staff is designed for; anything wider is drawn bigger. */
const BASE_WIDTH = 560
const MAX_SCALE = 1.5

/**
 * How much to enlarge the staff on a student screen so notes stay big and friendly on a tablet:
 * 1 up to 560 px wide, growing with the screen, never more than 1.5×.
 */
export function studentScale(width: number): number {
  return Math.min(MAX_SCALE, Math.max(1, width / BASE_WIDTH))
}

/** The playhead line and the highlighted section start a little above the top staff line and end a little below the bottom one. */
export const PLAYHEAD_TOP = 24
export const PLAYHEAD_HEIGHT = 72

/** A place on the staff stack: which line, and how far across it. */
export type BeatSpot = { systemIndex: number; x: number }

/**
 * Where `beat` (beats from the start of the score) is on the staff, so the playhead can sit on it.
 * Inside a bar time is spaced evenly, so the line glides at the tempo; at a bar line it hops over the bar line to the
 * next bar's first beat (and to the next line, after the last bar of one). Null when the beat is outside the music.
 */
export function locateBeat(systems: readonly System[], width: number, beat: number): BeatSpot | null {
  if (!(beat >= 0)) return null
  const barIndex = Math.floor(beat / BEATS_PER_BAR)
  const system = systems.find(({ bars }) => bars.length > 0 && bars[0].index <= barIndex && barIndex <= bars[bars.length - 1].index)
  if (!system) return null
  const rect = systemBars(width, system.index, system.bars.length, system.capacity)[barIndex - system.bars[0].index]
  return { systemIndex: system.index, x: beatToX(rect, beat - barIndex * BEATS_PER_BAR) }
}

/** A marked section on one line: where the band starts and how wide it is, and whether the section really begins / ends on this line. */
export type SectionSpan = { x: number; width: number; starts: boolean; ends: boolean }

/** Gap between the edge of the band and the first (or the next) notehead. */
const SECTION_PAD = 5

/**
 * The part of a line that a section covers, or null if it does not touch the line. A section is a run of whole bars
 * and part-bars, so on one line it is always one unbroken band: from just before its first note (or the line's first
 * bar line) to just before the note after it (or the last bar line).
 */
export function sectionSpan(system: System, width: number, section: BeatRange): SectionSpan | null {
  const rects = systemBars(width, system.index, system.bars.length, system.capacity)
  let left: number | null = null
  let right = 0
  let starts = false
  let ends = false

  system.bars.forEach((bar, i) => {
    const barStart = bar.index * BEATS_PER_BAR
    const barEnd = barStart + BEATS_PER_BAR
    if (section.to <= barStart || section.from >= barEnd) return
    const rect = rects[i]
    if (left === null) {
      starts = section.from >= barStart
      left = section.from <= barStart ? (i === 0 ? rect.noteStart - SECTION_PAD : rect.x) : beatToX(rect, section.from - barStart) - SECTION_PAD
    }
    ends = section.to <= barEnd
    right = section.to >= barEnd ? rect.x + rect.width : beatToX(rect, section.to - barStart) - SECTION_PAD
  })

  return left === null ? null : { x: left, width: Math.max(0, right - left), starts, ends }
}
