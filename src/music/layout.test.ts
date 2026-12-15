import { describe, expect, it } from 'vitest'
import { layoutScore, systemIndexOf, totalBeats } from '@/music/layout'
import { maryHadALittleLamb } from '@/music/seed'
import type { Duration, Note } from '@/music/types'

let id = 0
const n = (dur: Duration, step = 0): Note => ({ id: `t${id++}`, rest: false, step, dur })
const quarters = (count: number): Note[] => Array.from({ length: count }, () => n(1))

describe('totalBeats', () => {
  it('is 0 for no notes and sums durations otherwise', () => {
    expect(totalBeats([])).toBe(0)
    expect(totalBeats([n(0.5), n(1), n(2), n(4)])).toBe(7.5)
  })
})

describe('layoutScore', () => {
  it('gives an empty score one empty bar on one system', () => {
    const layout = layoutScore([])
    expect(layout.bars).toHaveLength(1)
    expect(layout.bars[0].notes).toEqual([])
    expect(layout.systems).toHaveLength(1)
    expect(layout.systems[0].bars).toHaveLength(1)
    expect(layout.totalBeats).toBe(0)
  })

  it('records start beats cumulatively', () => {
    const notes = [n(1), n(0.5), n(0.5), n(2)]
    const placed = layoutScore(notes).bars[0].notes
    expect(placed.map((p) => p.startBeat)).toEqual([0, 1, 1.5, 2])
    expect(placed.map((p) => p.beatInBar)).toEqual([0, 1, 1.5, 2])
  })

  it('splits notes into bars of 4 beats', () => {
    const layout = layoutScore([...quarters(4), n(2), n(2), ...quarters(2)])
    expect(layout.bars.map((b) => b.notes.length)).toEqual([4, 2, 2])
  })

  it('packs eighth notes into a bar', () => {
    const eighths = Array.from({ length: 8 }, () => n(0.5))
    const layout = layoutScore([...eighths, n(4)])
    expect(layout.bars[0].notes).toHaveLength(8)
    expect(layout.bars[1].notes).toHaveLength(1)
  })

  it('resets beatInBar at each bar line', () => {
    const layout = layoutScore([...quarters(4), n(2), n(1)])
    expect(layout.bars[1].notes.map((p) => p.beatInBar)).toEqual([0, 2])
    expect(layout.bars[1].notes.map((p) => p.startBeat)).toEqual([4, 6])
  })

  it('numbers bars from 0 across systems', () => {
    const layout = layoutScore(quarters(20)) // 5 full bars + 1 empty bar
    expect(layout.bars.map((b) => b.index)).toEqual([0, 1, 2, 3, 4, 5])
    expect(layout.systems[1].bars.map((b) => b.index)).toEqual([4, 5])
  })

  describe('room to keep writing', () => {
    it('keeps a partly filled last bar as the last bar', () => {
      const layout = layoutScore(quarters(6)) // bar 1 full, bar 2 half full
      expect(layout.bars).toHaveLength(2)
      expect(layout.bars[1].notes).toHaveLength(2)
    })

    it('adds an empty bar when the music ends exactly on a bar line', () => {
      const layout = layoutScore(quarters(8)) // two full bars
      expect(layout.bars).toHaveLength(3)
      expect(layout.bars[2].notes).toEqual([])
    })
  })

  describe('wrapping to systems', () => {
    it('keeps up to 4 bars on a system', () => {
      const layout = layoutScore(quarters(12)) // 3 full bars + empty bar = 4 bars
      expect(layout.systems).toHaveLength(1)
      expect(layout.systems[0].bars).toHaveLength(4)
    })

    it('starts a new system after 4 bars', () => {
      const layout = layoutScore(quarters(16)) // 4 full bars + empty bar
      expect(layout.systems).toHaveLength(2)
      expect(layout.systems.map((s) => s.bars.length)).toEqual([4, 1])
      expect(layout.systems[1].bars[0].notes).toEqual([])
    })

    it('numbers systems from 0', () => {
      const layout = layoutScore(quarters(40))
      expect(layout.systems.map((s) => s.index)).toEqual([0, 1, 2])
    })

    it('never puts more than 4 bars on a system', () => {
      for (let count = 0; count <= 70; count++) {
        const layout = layoutScore(quarters(count))
        for (const system of layout.systems) {
          expect(system.bars.length).toBeGreaterThan(0)
          expect(system.bars.length).toBeLessThanOrEqual(4)
        }
      }
    })
  })

  it('puts a note that runs past a bar line in the bar where it starts', () => {
    // 3 quarters, then a half note starting on beat 4: it overflows into the next bar.
    const layout = layoutScore([...quarters(3), n(2)])
    expect(layout.bars[0].notes).toHaveLength(4)
    expect(layout.bars[0].notes[3].beatInBar).toBe(3)
    expect(layout.bars).toHaveLength(2) // total is 5 beats, so bar 2 exists and is empty
    expect(layout.bars[1].notes).toEqual([])
  })

  it('does not lose or reorder notes', () => {
    const notes = [n(1), n(0.5), n(0.5), n(2), n(4), n(1), n(1), n(2)]
    const flat = layoutScore(notes).bars.flatMap((b) => b.notes.map((p) => p.note.id))
    expect(flat).toEqual(notes.map((x) => x.id))
  })
})

describe('layoutScore: indexes and slots', () => {
  it('numbers each placed note by its position in the notes array', () => {
    const notes = [...quarters(5), n(2)]
    const flat = layoutScore(notes).bars.flatMap((b) => b.notes)
    expect(flat.map((p) => p.index)).toEqual([0, 1, 2, 3, 4, 5])
  })

  it('has one slot per note, at that note\'s beat', () => {
    const layout = layoutScore([n(1), n(0.5), n(0.5), n(2)])
    expect(layout.bars[0].slots.slice(0, 4)).toEqual([
      { index: 0, beatInBar: 0 },
      { index: 1, beatInBar: 1 },
      { index: 2, beatInBar: 1.5 },
      { index: 3, beatInBar: 2 },
    ])
  })

  it('adds an append slot to the last bar only', () => {
    const layout = layoutScore(quarters(6)) // bar 1 full, bar 2 has two quarters
    expect(layout.bars[0].slots).toHaveLength(4)
    expect(layout.bars[1].slots).toEqual([
      { index: 4, beatInBar: 0 },
      { index: 5, beatInBar: 1 },
      { index: 6, beatInBar: 2 }, // append: right after the last note
    ])
  })

  it('gives the empty open bar a single append slot, also for an empty score', () => {
    expect(layoutScore([]).bars[0].slots).toEqual([{ index: 0, beatInBar: 0 }])
    const full = layoutScore(quarters(4))
    expect(full.bars[1].slots).toEqual([{ index: 4, beatInBar: 0 }])
  })
})

describe('seed score: Mary Had a Little Lamb', () => {
  const layout = layoutScore(maryHadALittleLamb.notes)

  it('is 8 bars of exactly 4 beats, then an empty bar to keep writing', () => {
    expect(layout.totalBeats).toBe(32)
    expect(layout.bars).toHaveLength(9)
    for (const bar of layout.bars.slice(0, 8)) {
      expect(totalBeats(bar.notes.map((p) => p.note))).toBe(4)
    }
    expect(layout.bars[8].notes).toEqual([])
  })

  it('wraps 4 + 4 + 1', () => {
    expect(layout.systems.map((s) => s.bars.length)).toEqual([4, 4, 1])
  })

  it('has a quarter rest on beat 4 of bar 6', () => {
    const last = layout.bars[5].notes.at(-1)
    expect(last?.note.rest).toBe(true)
    expect(last?.note.dur).toBe(1)
    expect(last?.beatInBar).toBe(3)
  })

  it('ends on a whole note C4', () => {
    const last = layout.bars[7].notes
    expect(last).toHaveLength(1)
    expect(last[0].note).toMatchObject({ rest: false, step: -2, dur: 4 })
  })

  it('stays inside the A3–C6 range', () => {
    for (const note of maryHadALittleLamb.notes.filter((x) => !x.rest)) {
      expect(note.step).toBeGreaterThanOrEqual(-4)
      expect(note.step).toBeLessThanOrEqual(12)
    }
  })
})

describe('systemIndexOf', () => {
  it('finds the staff line a note is on', () => {
    const notes = quarters(20) // five bars: the fifth wraps onto line 2
    const { systems } = layoutScore(notes)
    expect(systemIndexOf(systems, notes[0].id)).toBe(0)
    expect(systemIndexOf(systems, notes[15].id)).toBe(0)
    expect(systemIndexOf(systems, notes[16].id)).toBe(1)
  })

  it('says -1 for a note that is not there', () => {
    expect(systemIndexOf(layoutScore(quarters(3)).systems, 'nope')).toBe(-1)
  })
})

describe('layoutScore with fewer bars per line', () => {
  it('wraps after that many bars, and says how many a full line holds', () => {
    const { systems } = layoutScore(quarters(4 * 5), 2) // 5 full bars + the open one
    expect(systems.map((system) => system.bars.length)).toEqual([2, 2, 2])
    expect(systems.every((system) => system.capacity === 2)).toBe(true)
  })

  it('puts one bar per line at the smallest', () => {
    const { systems } = layoutScore(quarters(8), 1)
    expect(systems.map((system) => system.bars.length)).toEqual([1, 1, 1])
  })

  it('keeps the default of 4, which is what the teacher sees', () => {
    const { systems } = layoutScore(quarters(4 * 5))
    expect(systems.map((system) => system.bars.length)).toEqual([4, 2])
    expect(systems[0].capacity).toBe(4)
  })

  it('treats a nonsense count as the default, and never allows more than 4', () => {
    for (const bad of [0, -3, NaN, Infinity]) expect(layoutScore(quarters(4), bad).systems[0].capacity).toBe(bad === 0 || bad === -3 ? 1 : 4)
    expect(layoutScore(quarters(4), 9).systems[0].capacity).toBe(4)
    expect(layoutScore(quarters(4), 2.9).systems[0].capacity).toBe(2)
  })

  it('does not change the bars, the slots or the open last bar', () => {
    const notes = quarters(4 * 4) // ends exactly on a bar line
    const four = layoutScore(notes, 4)
    const two = layoutScore(notes, 2)
    expect(two.bars).toEqual(four.bars)
    expect(two.totalBeats).toBe(four.totalBeats)
    expect(two.bars[two.bars.length - 1].notes).toHaveLength(0) // there is always room to keep writing
  })

  it('wraps the open bar onto a new line when the last line is full', () => {
    const { systems } = layoutScore(quarters(4 * 2), 2) // two full bars: the open third starts line 2
    expect(systems).toHaveLength(2)
    expect(systems[1].bars).toHaveLength(1)
    expect(systems[1].bars[0].notes).toHaveLength(0)
  })
})

describe('tied notes', () => {
  it('a note knows when the one before it is tied to it, even across a bar line', () => {
    const notes: Note[] = [n(3), { ...n(1), tied: true }, n(1), n(1)]
    const placed = layoutScore(notes).bars.flatMap((bar) => bar.notes)
    expect(placed.map((p) => p.tiedIn)).toEqual([false, false, true, false])
  })
})

describe('slurred notes', () => {
  it('a note knows when the one before it is slurred to it, even across a bar line', () => {
    const notes: Note[] = [n(3), { ...n(1), slurred: true }, n(1), n(1)]
    const placed = layoutScore(notes).bars.flatMap((bar) => bar.notes)
    expect(placed.map((p) => p.slurredIn)).toEqual([false, false, true, false])
  })
})
