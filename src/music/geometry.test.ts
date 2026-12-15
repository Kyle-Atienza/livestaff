import { describe, expect, it } from 'vitest'
import {
  BOTTOM_LINE_Y,
  HEAD_WIDTH,
  MAX_BAR_WIDTH,
  MIN_BAR_WIDTH,
  STEP_PX,
  beatToX,
  fitBarsPerSystem,
  hitTest,
  lineWidthFor,
  locateBeat,
  labelWidths,
  nameCircleSize,
  nearestNoteId,
  notePositions,
  sectionSpan,
  stackHeight,
  stepToY,
  studentScale,
  systemHeight,
  systemBars,
  xToBeat,
  yToStep,
} from '@/music/geometry'
import { layoutScore } from '@/music/layout'
import { maryHadALittleLamb } from '@/music/seed'
import type { Duration, Note } from '@/music/types'

const quarters = (count: number): Note[] =>
  Array.from({ length: count }, (_, i) => ({ id: `q${i}`, rest: false, step: 0, dur: 1 as Duration }))

describe('pitch ↔ y', () => {
  it('puts E4 on the bottom line and F5 on the top line', () => {
    expect(stepToY(0)).toBe(BOTTOM_LINE_Y)
    expect(stepToY(8)).toBe(BOTTOM_LINE_Y - 8 * STEP_PX) // 40
  })

  it('round-trips every step in range', () => {
    for (let step = -4; step <= 12; step++) expect(yToStep(stepToY(step))).toBe(step)
  })

  it('snaps to the nearest step and clamps to A3–C6', () => {
    expect(yToStep(stepToY(2) + 2)).toBe(2)
    expect(yToStep(stepToY(2) - 2)).toBe(2)
    expect(yToStep(-50)).toBe(12)
    expect(yToStep(500)).toBe(-4)
  })
})

describe('systemBars', () => {
  it('makes bars of equal width that fill a full system', () => {
    const bars = systemBars(1000, 1, 4)
    const widths = bars.slice(1).map((b) => b.width)
    expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(1) // equal, give or take pixel rounding
    // The first bar is wider: it also holds the clef.
    expect(bars[0].width).toBeGreaterThan(bars[1].width)
    expect(bars[3].x + bars[3].width).toBe(998) // right edge: width minus the 2px margin
  })

  it('keeps bars contiguous', () => {
    const bars = systemBars(900, 0, 4)
    for (let i = 1; i < bars.length; i++) expect(bars[i].x).toBe(bars[i - 1].x + bars[i - 1].width)
  })

  it('gives a half-empty last line bars as wide as the lines above', () => {
    const full = systemBars(1000, 1, 4)
    const partial = systemBars(1000, 2, 1)
    expect(partial).toHaveLength(1)
    expect(partial[0].width).toBe(full[0].width)
  })

  it('leaves room for the time signature on the first line only', () => {
    expect(systemBars(1000, 0, 1)[0].noteStart).toBeGreaterThan(systemBars(1000, 1, 1)[0].noteStart)
  })
})

describe('beat ↔ x', () => {
  const [bar] = systemBars(1000, 1, 4)

  it('spaces time evenly between beat 1 and the end of beat 4', () => {
    expect(beatToX(bar, 0)).toBe(bar.noteStart)
    expect(beatToX(bar, 4)).toBe(bar.noteEnd)
    expect(beatToX(bar, 2)).toBeCloseTo((bar.noteStart + bar.noteEnd) / 2, 10)
  })

  it('xToBeat undoes beatToX', () => {
    for (const beat of [0, 0.5, 1, 2.5, 3]) expect(xToBeat(bar, beatToX(bar, beat))).toBeCloseTo(beat, 10)
  })
})

describe('hitTest', () => {
  const width = 1000
  const layout = layoutScore(maryHadALittleLamb.notes)
  const first = layout.systems[0]
  const rects = systemBars(width, 0, 4)
  /** Pointer x that is over the middle of a note placed at `beat` of bar `b`. */
  const over = (b: number, beat: number) => beatToX(rects[b], beat) + HEAD_WIDTH / 2

  it('finds the note under the pointer', () => {
    const hit = hitTest(first, width, over(0, 2), stepToY(2))
    expect(hit?.slot).toEqual({ index: 2, beatInBar: 2 }) // third note of the piece
    expect(hit?.barIndex).toBe(0)
    expect(hit?.x).toBe(beatToX(rects[0], 2))
    expect(hit?.step).toBe(2)
  })

  it('snaps to the nearest slot in time, not just the exact one', () => {
    // Between beat 1 and beat 2 of bar 1: a little left of the middle goes to beat 1.
    const x1 = beatToX(rects[0], 1)
    const x2 = beatToX(rects[0], 2)
    expect(hitTest(first, width, (x1 + x2) / 2 - 3 + HEAD_WIDTH / 2, 80)?.slot.beatInBar).toBe(1)
    expect(hitTest(first, width, (x1 + x2) / 2 + 3 + HEAD_WIDTH / 2, 80)?.slot.beatInBar).toBe(2)
  })

  it('picks the bar by x, with global indexes', () => {
    const hit = hitTest(first, width, over(2, 1), 80) // bar 3, second note: D D D(half) → index 7+...
    expect(hit?.barIndex).toBe(2)
    expect(hit?.slot.index).toBe(8) // bar 1 has 4 notes, bar 2 has 3, so bar 3 starts at index 7
  })

  it('clamps to the first and last bar when the pointer is outside the system', () => {
    expect(hitTest(first, width, -50, 80)?.barIndex).toBe(0)
    expect(hitTest(first, width, 5000, 80)?.barIndex).toBe(3)
  })

  it('lands on "append" when you click after the last note of the open bar', () => {
    const notes = quarters(6) // bar 1 full, bar 2 has two quarters
    const system = layoutScore(notes).systems[0]
    const r = systemBars(width, 0, 2)
    const hit = hitTest(system, width, beatToX(r[1], 3.5), 60)
    expect(hit?.slot).toEqual({ index: 6, beatInBar: 2 })
    expect(hit?.x).toBe(beatToX(r[1], 2))
  })

  it('can target the empty open bar on its own line', () => {
    const notes = quarters(16) // four full bars, so the open bar is on line 2
    const layout = layoutScore(notes)
    const hit = hitTest(layout.systems[1], width, 300, 80)
    expect(hit?.slot).toEqual({ index: 16, beatInBar: 0 })
    expect(hit?.barIndex).toBe(4)
  })

  it('reads the pitch from y', () => {
    expect(hitTest(first, width, over(0, 0), stepToY(7))?.step).toBe(7)
    expect(hitTest(first, width, over(0, 0), stepToY(-4))?.step).toBe(-4)
  })
})

describe('notePositions', () => {
  const width = 800
  const notes: Note[] = [
    { id: 'a', rest: false, step: 0, dur: 1 }, // E4
    { id: 'b', rest: false, step: 8, dur: 0.5 }, // F5
    { id: 'c', rest: false, step: 2, dur: 0.5 }, // G4
    { id: 'd', rest: true, step: 0, dur: 2 },
  ]
  const [system] = layoutScore(notes).systems

  it('lists every note in order, with its letter and none for a rest', () => {
    const positions = notePositions(system, width)
    expect(positions.map((p) => p.id)).toEqual(['a', 'b', 'c', 'd'])
    expect(positions.map((p) => p.letter)).toEqual(['E', 'F', 'G', null])
    expect(positions.map((p) => p.rest)).toEqual([false, false, false, true])
  })

  it('centres each on its notehead: the same x and y that drawing and clicking use', () => {
    const rect = systemBars(width, 0, 1)[0]
    const [a, b] = notePositions(system, width)
    expect(a.x).toBe(beatToX(rect, 0) + HEAD_WIDTH / 2)
    expect(a.y).toBe(stepToY(0))
    expect(b.x).toBe(beatToX(rect, 1) + HEAD_WIDTH / 2)
    expect(b.y).toBe(stepToY(8))
  })

  it('hangs a rest on the middle line whatever its stored step', () => {
    const rest = notePositions(system, width)[3]
    expect(rest.y).toBe(stepToY(4))
  })

  it('puts notes of later bars in their own bar', () => {
    const [line] = layoutScore(quarters(8)).systems // two full bars, and the open one
    const positions = notePositions(line, width)
    const rects = systemBars(width, 0, line.bars.length)
    expect(positions[4].x).toBe(beatToX(rects[1], 0) + HEAD_WIDTH / 2)
  })
})

describe('notePositions: labels', () => {
  it('carries each note label, and null for a note without one', () => {
    const notes: Note[] = [
      { id: 'a', rest: false, step: 0, dur: 1, label: '1' },
      { id: 'b', rest: false, step: 2, dur: 1 },
      { id: 'c', rest: true, step: 0, dur: 2, label: 'breathe' },
    ]
    const [system] = layoutScore(notes).systems
    expect(notePositions(system, 800).map((p) => p.label)).toEqual(['1', null, 'breathe'])
  })
})

describe('labelWidths', () => {
  const at = (id: string, x: number, label: string | null) => ({ id, rest: false, letter: 'C' as const, label, x, y: 0, room: Infinity })

  it('gives a lone label the room to the nearer edge of the line, both ways', () => {
    const widths = labelWidths([at('a', 100, 'hello'), at('b', 140, null)], 500)
    expect(widths.get('a')).toBe(2 * 100) // the line starts 100 px to its left, which is nearer than the end
    expect(widths.has('b')).toBe(false) // no label, no width
  })

  it('shares the gap between two labelled neighbours, and ignores the notes between them that have no label', () => {
    const widths = labelWidths([at('a', 100, 'x'), at('m', 130, null), at('b', 160, 'y'), at('c', 400, 'z')], 800)
    // a and b are 60 apart: half each, so 30 either side of the midpoint 130
    expect(widths.get('a')).toBe(2 * 30)
    expect(widths.get('b')).toBe(2 * 30)
  })

  it('never goes below a character and an ellipsis', () => {
    const widths = labelWidths([at('a', 100, 'x'), at('b', 106, 'y')], 800)
    expect(widths.get('a')).toBe(14)
    expect(widths.get('b')).toBe(14)
  })

  it('is empty when there are no labels', () => {
    expect(labelWidths([at('a', 100, null)], 500).size).toBe(0)
    expect(labelWidths([], 500).size).toBe(0)
  })
})

describe('nearestNoteId', () => {
  const width = 800
  const { systems } = layoutScore(quarters(20)) // 5 bars full, then the open bar: two lines
  const xOf = (systemIndex: number, k: number) => notePositions(systems[systemIndex], width)[k].x

  it('is the note whose middle is closest to x', () => {
    expect(nearestNoteId(systems, width, 0, xOf(0, 2))).toBe('q2')
    expect(nearestNoteId(systems, width, 0, xOf(0, 2) + 3)).toBe('q2')
    const between = (xOf(0, 2) + xOf(0, 3)) / 2
    expect(nearestNoteId(systems, width, 0, between + 1)).toBe('q3')
    expect(nearestNoteId(systems, width, 0, between - 1)).toBe('q2')
  })

  it('is the first note before the line starts and the last one past its end', () => {
    expect(nearestNoteId(systems, width, 0, -50)).toBe('q0')
    expect(nearestNoteId(systems, width, 0, 5000)).toBe('q15')
  })

  it('works on the line it is asked about', () => {
    expect(nearestNoteId(systems, width, 1, xOf(1, 1))).toBe('q17')
  })

  it('answers with the last note before a line that has no notes of its own', () => {
    const full = layoutScore(quarters(16)) // the open bar is alone on its line
    expect(full.systems).toHaveLength(2)
    expect(full.systems[1].bars[0].notes).toHaveLength(0)
    expect(nearestNoteId(full.systems, width, 1, 100)).toBe('q15')
  })

  it('is null when there are no notes at all', () => {
    expect(nearestNoteId(layoutScore([]).systems, width, 0, 100)).toBeNull()
  })
})

describe('notePositions: room under each note', () => {
  it('is the distance to the next note in the line, and unlimited for the last', () => {
    const [system] = layoutScore(quarters(4)).systems
    const positions = notePositions(system, 800)
    expect(positions[0].room).toBeCloseTo(positions[1].x - positions[0].x)
    expect(positions[2].room).toBeCloseTo(positions[3].x - positions[2].x)
    expect(positions[3].room).toBe(Infinity)
  })

  it('is smaller for eighth notes than for quarters', () => {
    const eighths: Note[] = [0, 1].map((i) => ({ id: `e${i}`, rest: false, step: 0, dur: 0.5 as Duration }))
    const [system] = layoutScore([...eighths, ...quarters(2)]).systems
    const [first, , third] = notePositions(system, 800)
    expect(first.room).toBeLessThan(third.room)
  })
})

describe('nameCircleSize', () => {
  const at = (room: number) => ({ id: 'x', rest: false, letter: 'C' as const, label: null, x: 0, y: 0, room })

  it('is as wide as the tightest pair of notes allows, less a small gap', () => {
    expect(nameCircleSize([at(Infinity), at(24), at(40)])).toBe(22)
  })

  it('never gets bigger than 28 or smaller than 16', () => {
    expect(nameCircleSize([at(200)])).toBe(28)
    expect(nameCircleSize([at(Infinity)])).toBe(28)
    expect(nameCircleSize([at(8), at(60)])).toBe(16)
  })

  it('is the same for every note on a line (they look even)', () => {
    const [system] = layoutScore(quarters(4)).systems
    const positions = notePositions(system, 800)
    const size = nameCircleSize(positions)
    expect(size).toBeGreaterThanOrEqual(16)
    expect(size).toBeLessThanOrEqual(28)
  })
})

describe('box heights', () => {
  it('adds the name row only when names are shown', () => {
    expect(systemHeight(false)).toBe(120)
    expect(systemHeight(true)).toBeGreaterThan(systemHeight(false))
  })

  it('stacks lines with a gap between them and none after the last', () => {
    expect(stackHeight(0, false)).toBe(0)
    expect(stackHeight(1, false)).toBe(systemHeight(false))
    expect(stackHeight(3, true)).toBe(3 * systemHeight(true) + 2 * 8)
  })
})

describe('studentScale', () => {
  it('is 1 on a phone-sized screen and grows with the width', () => {
    expect(studentScale(320)).toBe(1)
    expect(studentScale(560)).toBe(1)
    expect(studentScale(700)).toBeCloseTo(1.25)
  })

  it('stops growing at 1.5', () => {
    expect(studentScale(840)).toBe(1.5)
    expect(studentScale(2000)).toBe(1.5)
  })

  it('never shrinks, even for a width that was not measured yet', () => {
    expect(studentScale(0)).toBe(1)
  })
})

describe('fitBarsPerSystem', () => {
  it('fits 4 bars on a normal screen and never more', () => {
    expect(fitBarsPerSystem(560)).toBe(4)
    expect(fitBarsPerSystem(1000)).toBe(4)
    expect(fitBarsPerSystem(5000)).toBe(4)
  })

  it('takes fewer bars as the line gets narrower', () => {
    expect(fitBarsPerSystem(480)).toBe(3)
    expect(fitBarsPerSystem(375)).toBe(2)
    expect(fitBarsPerSystem(260)).toBe(1)
  })

  it('always fits at least one bar, whatever the width', () => {
    expect(fitBarsPerSystem(0)).toBe(1)
    expect(fitBarsPerSystem(-50)).toBe(1)
    expect(fitBarsPerSystem(NaN)).toBe(1)
  })

  it('never squeezes a bar below the minimum', () => {
    for (let width = 100; width <= 900; width += 7) {
      const count = fitBarsPerSystem(width)
      if (count === 1) continue // one bar may be squeezed: there is nothing fewer to take
      const bars = systemBars(width, 0, count, count)
      for (const bar of bars) expect(bar.width).toBeGreaterThanOrEqual(MIN_BAR_WIDTH - 1)
    }
  })
})

describe('lineWidthFor', () => {
  it('uses all the room until bars would be stretched too wide', () => {
    expect(lineWidthFor(600, 4)).toBe(600)
  })

  it('stops there: wider space leaves the rest empty', () => {
    const full = lineWidthFor(5000, 4)
    expect(full).toBeLessThan(5000)
    expect(systemBars(full, 1, 4, 4)[1].width).toBeLessThanOrEqual(MAX_BAR_WIDTH + 8) // (a bar after the first: the first also holds the clef)
  })

  it('is narrower for fewer bars', () => {
    expect(lineWidthFor(5000, 2)).toBeLessThan(lineWidthFor(5000, 4))
  })
})

describe('bars at a smaller capacity', () => {
  it('are wider, because fewer share the line', () => {
    expect(systemBars(800, 0, 2, 2)[0].width).toBeGreaterThan(systemBars(800, 0, 2, 4)[0].width)
  })

  it('keep a half-empty last line lined up with the lines above', () => {
    const [full, last] = layoutScore(quarters(8 * 4 + 2), 3).systems.slice(-2)
    const above = systemBars(700, full.index, full.bars.length, full.capacity)
    const below = systemBars(700, last.index, last.bars.length, last.capacity)
    expect(below[0].x).toBe(above[0].x)
    expect(below[0].width).toBe(above[0].width)
  })

  it('share their positions with hit-testing and the letter circles (system.capacity is used everywhere)', () => {
    const [system] = layoutScore(quarters(8), 2).systems
    const rects = systemBars(600, 0, system.bars.length, system.capacity)
    const positions = notePositions(system, 600)
    expect(positions[0].x).toBe(beatToX(rects[0], 0) + HEAD_WIDTH / 2)
    expect(positions).toHaveLength(8) // two full bars of 4 notes fit this line
    expect(positions[4].x).toBe(beatToX(rects[1], 0) + HEAD_WIDTH / 2)
    const hit = hitTest(system, 600, rects[1].x + 5, 80)
    expect(hit?.barIndex).toBe(1)
  })
})

describe('locateBeat (where the playhead goes)', () => {
  const width = 640
  const { systems } = layoutScore(quarters(20)) // 5 bars of music: a full line of 4, then a line with bar 5 and the open bar 6

  it('puts the start of a note exactly where that note is drawn', () => {
    const rects = systemBars(width, 0, 4)
    expect(locateBeat(systems, width, 0)).toEqual({ systemIndex: 0, x: beatToX(rects[0], 0) })
    expect(locateBeat(systems, width, 6)).toEqual({ systemIndex: 0, x: beatToX(rects[1], 2) })
    expect(locateBeat(systems, width, 15)).toEqual({ systemIndex: 0, x: beatToX(rects[3], 3) })
  })

  it('glides evenly through a bar, in step with the tempo', () => {
    const a = locateBeat(systems, width, 4)!.x
    const b = locateBeat(systems, width, 5)!.x
    const c = locateBeat(systems, width, 6)!.x
    expect(c - b).toBeCloseTo(b - a, 6)
    expect(locateBeat(systems, width, 4.5)!.x).toBeCloseTo((a + b) / 2, 6)
  })

  it('moves on to the next line after the last bar of a line', () => {
    expect(locateBeat(systems, width, 15.99)!.systemIndex).toBe(0)
    const next = locateBeat(systems, width, 16)!
    expect(next.systemIndex).toBe(1)
    expect(next.x).toBe(beatToX(systemBars(width, 1, 1)[0], 0))
  })

  it('follows the line breaks of a narrower screen (fewer bars to a line)', () => {
    const narrow = layoutScore(quarters(12), 2).systems // 3 bars at 2 a line
    expect(locateBeat(narrow, 300, 7.5)!.systemIndex).toBe(0)
    expect(locateBeat(narrow, 300, 8)!.systemIndex).toBe(1)
  })

  it('is nowhere outside the music', () => {
    expect(locateBeat(systems, width, -1)).toBeNull()
    expect(locateBeat(systems, width, Number.NaN)).toBeNull()
    expect(locateBeat(systems, width, 20)?.systemIndex).toBe(1) // the empty bar kept for writing is a real place
    expect(locateBeat(systems, width, 24)).toBeNull() // past it
  })
})

describe('sectionSpan (the highlighted band)', () => {
  const width = 640
  const { systems } = layoutScore(quarters(20)) // line 1: bars 1–4, line 2: bar 5 and the open bar 6

  it('starts just before the first note and ends just before the note after the section', () => {
    const rects = systemBars(width, 0, 4)
    const span = sectionSpan(systems[0], width, { from: 5, to: 7 })!
    expect(span.x).toBe(beatToX(rects[1], 1) - 5)
    expect(span.x + span.width).toBe(beatToX(rects[1], 3) - 5)
    expect(span).toMatchObject({ starts: true, ends: true })
  })

  it('covers whole bars out to the bar lines', () => {
    const rects = systemBars(width, 0, 4)
    const span = sectionSpan(systems[0], width, { from: 4, to: 12 })! // bars 2 and 3
    expect(span.x).toBe(rects[1].x)
    expect(span.x + span.width).toBe(rects[2].x + rects[2].width)
  })

  it('is one unbroken band across several bars of a line', () => {
    const rects = systemBars(width, 0, 4)
    const span = sectionSpan(systems[0], width, { from: 2, to: 14 })!
    expect(span.x).toBe(beatToX(rects[0], 2) - 5)
    expect(span.x + span.width).toBe(beatToX(rects[3], 2) - 5)
  })

  it('splits across two lines: the first runs to the end of its line, the second picks up at its start', () => {
    const rects0 = systemBars(width, 0, 4)
    const rects1 = systemBars(width, 1, 2)
    const first = sectionSpan(systems[0], width, { from: 14, to: 18 })!
    expect(first).toMatchObject({ starts: true, ends: false })
    expect(first.x + first.width).toBe(rects0[3].x + rects0[3].width)
    const second = sectionSpan(systems[1], width, { from: 14, to: 18 })!
    expect(second).toMatchObject({ starts: false, ends: true })
    expect(second.x).toBe(rects1[0].noteStart - 5) // just after the clef
  })

  it('is null on a line the section does not touch', () => {
    expect(sectionSpan(systems[1], width, { from: 0, to: 8 })).toBeNull()
    expect(sectionSpan(systems[0], width, { from: 16, to: 20 })).toBeNull()
  })
})
