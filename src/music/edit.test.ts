import { describe, expect, it } from 'vitest'
import {
  adjacentId,
  beatsBefore,
  deleteNotes,
  fillWithRests,
  fitsInBar,
  insertLetter,
  placeAt,
  setDuration,
  setLabel,
  shiftPitches,
  toggleRests,
  toggleSlurs,
  toggleTies,
  type EditResult,
  type IdFactory,
} from '@/music/edit'
import { totalBeats } from '@/music/layout'
import { maryHadALittleLamb } from '@/music/seed'
import type { Duration, Note } from '@/music/types'

let counter = 0
const newId: IdFactory = () => `new-${counter++}`
const n = (id: string, step: number, dur: Duration): Note => ({ id, rest: false, step, dur })
const r = (id: string, dur: Duration): Note => ({ id, rest: true, step: 4, dur })
const tie = (note: Note): Note => ({ ...note, tied: true })
const slur = (note: Note): Note => ({ ...note, slurred: true })

/** Unwraps a successful edit (fails the test if it was refused). */
function done(result: EditResult) {
  if (!result.ok) throw new Error(`edit refused: ${result.notice}`)
  return result
}
const shape = (notes: readonly Note[]) => notes.map((x) => `${x.rest ? 'r' : 'n'}${x.dur}`)
const ids = (notes: readonly Note[]) => notes.map((x) => x.id)

/** A full bar of four quarters a b c d, then an open bar with two quarters e f. */
const sample = () => [n('a', 0, 1), n('b', 1, 1), n('c', 2, 1), n('d', 3, 1), n('e', 0, 1), n('f', 1, 1)]

describe('fitsInBar', () => {
  it('accepts notes that end on or before the bar line and refuses ones that cross it', () => {
    expect(fitsInBar(0, 4)).toBe(true)
    expect(fitsInBar(3, 1)).toBe(true)
    expect(fitsInBar(3, 2)).toBe(false)
    expect(fitsInBar(4, 4)).toBe(true) // bar 2 starts at beat 4
    expect(fitsInBar(7.5, 0.5)).toBe(true)
    expect(fitsInBar(7.5, 1)).toBe(false)
  })
})

describe('fillWithRests', () => {
  const total = (rests: Note[]) => totalBeats(rests)

  it('fills the gap exactly', () => {
    for (const gap of [0.5, 1, 1.5, 2, 2.5, 3, 3.5]) {
      expect(total(fillWithRests(0, gap, newId))).toBe(gap)
    }
  })

  it('uses the biggest rests that start on their own beat', () => {
    expect(shape(fillWithRests(1, 3, newId))).toEqual(['r1', 'r2']) // quarter on beat 2, then half on beat 3
    expect(shape(fillWithRests(0, 3, newId))).toEqual(['r2', 'r1'])
    expect(shape(fillWithRests(0, 4, newId))).toEqual(['r4'])
    expect(shape(fillWithRests(2.5, 1.5, newId))).toEqual(['r0.5', 'r1'])
  })

  it('makes nothing for no gap', () => {
    expect(fillWithRests(0, 0, newId)).toEqual([])
  })
})

describe('placeAt', () => {
  it('appends at the end of the music', () => {
    const { notes, selectedId } = done(placeAt(sample(), 6, { rest: false, step: 5, dur: 1 }, newId))
    expect(notes).toHaveLength(7)
    expect(notes[6]).toMatchObject({ step: 5, dur: 1, rest: false })
    expect(selectedId).toBe(notes[6].id) // the new note becomes selected
  })

  it('appends into an empty score', () => {
    const { notes } = done(placeAt([], 0, { rest: false, step: 2, dur: 2 }, newId))
    expect(notes).toHaveLength(1)
  })

  it('replaces a note of the same length in place', () => {
    const { notes } = done(placeAt(sample(), 1, { rest: false, step: 7, dur: 1 }, newId))
    expect(ids(notes).filter((id) => id !== notes[1].id)).toEqual(['a', 'c', 'd', 'e', 'f'])
    expect(notes[1].step).toBe(7)
    expect(totalBeats(notes)).toBe(6)
  })

  it('leaves rests behind when the new note is shorter', () => {
    const notes = [n('h', 0, 2), n('x', 0, 1), n('y', 0, 1)]
    const result = done(placeAt(notes, 0, { rest: false, step: 3, dur: 1 }, newId))
    expect(shape(result.notes)).toEqual(['n1', 'r1', 'n1', 'n1'])
  })

  it('swallows following notes when the new note is longer', () => {
    const result = done(placeAt(sample(), 0, { rest: false, step: 3, dur: 2 }, newId))
    // a and b are replaced by the half note; c d stay
    expect(shape(result.notes)).toEqual(['n2', 'n1', 'n1', 'n1', 'n1'])
    expect(ids(result.notes).slice(1)).toEqual(['c', 'd', 'e', 'f'])
  })

  it('turns the part of a swallowed note that sticks out into rests', () => {
    const notes = [n('w', 0, 4), n('x', 0, 1)]
    const result = done(placeAt(notes, 0, { rest: false, step: 3, dur: 1 }, newId))
    expect(shape(result.notes)).toEqual(['n1', 'r1', 'r2', 'n1']) // quarter, then 3 beats of rest (aligned), then x
    expect(totalBeats(result.notes)).toBe(5)
  })

  it('can write a rest', () => {
    const result = done(placeAt(sample(), 2, { rest: true, step: 4, dur: 1 }, newId))
    expect(result.notes[2]).toMatchObject({ rest: true, dur: 1 })
  })

  it('may run past the end of the music inside the open bar', () => {
    // e f occupy beats 4–6 of the open bar; a half note on e swallows e and f, ending at beat 6.
    const result = done(placeAt(sample(), 4, { rest: false, step: 3, dur: 2 }, newId))
    expect(shape(result.notes)).toEqual(['n1', 'n1', 'n1', 'n1', 'n2'])
    // a whole note on e would run to beat 8: still in the open bar.
    const whole = done(placeAt(sample(), 4, { rest: false, step: 3, dur: 4 }, newId))
    expect(totalBeats(whole.notes)).toBe(8)
  })

  describe('a note that would cross a bar line is written as tied notes', () => {
    /** The notes from index `from` on, as "step:length" with a ~ after the ones tied to the next. */
    const written = (notes: readonly Note[], from: number, count: number) =>
      notes.slice(from, from + count).map((x) => `${x.rest ? 'r' : x.step}:${x.dur}${x.tied ? '~' : ''}`)

    it('half note on beat 4: a quarter tied to a quarter in the next bar', () => {
      const result = done(placeAt(sample(), 3, { rest: false, step: 3, dur: 2 }, newId))
      expect(written(result.notes, 3, 3)).toEqual(['3:1~', '3:1', '1:1']) // e is written over, f stays
      expect(totalBeats(result.notes)).toBe(6)
    })

    it('whole note on beat 2: a dotted half to the bar line, then a quarter', () => {
      const result = done(placeAt(sample(), 1, { rest: false, step: 3, dur: 4 }, newId))
      expect(written(result.notes, 0, 4)).toEqual(['0:1', '3:3~', '3:1', '1:1'])
    })

    it('whole note on beat 3: two tied half notes', () => {
      const result = done(placeAt(sample(), 2, { rest: false, step: 3, dur: 4 }, newId))
      expect(written(result.notes, 2, 2)).toEqual(['3:2~', '3:2'])
      expect(totalBeats(result.notes)).toBe(6) // f was swallowed with the rest of the span: the open bar ends where the note does
    })

    it('whole note on beat 4: a quarter, then a dotted half in the next bar', () => {
      const result = done(placeAt(sample(), 3, { rest: false, step: 3, dur: 4 }, newId))
      expect(written(result.notes, 3, 2)).toEqual(['3:1~', '3:3'])
    })

    it('pieces start where they can: an eighth up to the bar line, then a dotted quarter after it', () => {
      const notes = [
        n('a', 0, 1), n('b', 0, 1), n('c', 0, 1), n('d', 0, 1),
        n('e', 0, 1), n('f', 0, 1), n('g', 0, 1), n('h', 0, 0.5), n('i', 0, 0.5),
      ]
      // A half note on the last eighth of bar 2 (beat 7.5 of the music).
      const result = done(placeAt(notes, 8, { rest: false, step: 3, dur: 2 }, newId))
      expect(written(result.notes, 8, 2)).toEqual(['3:0.5~', '3:1.5'])
    })

    it('appending a half note with 1 beat left in the open bar starts a new bar', () => {
      const notes = [...sample(), n('g', 0, 1)] // open bar now has 3 beats used
      const result = done(placeAt(notes, 7, { rest: false, step: 3, dur: 2 }, newId))
      expect(written(result.notes, 7, 2)).toEqual(['3:1~', '3:1'])
      expect(totalBeats(result.notes)).toBe(9)
    })

    it('selects the last piece of a new note, so the next note is written after all of it', () => {
      const result = done(placeAt(sample(), 2, { rest: false, step: 3, dur: 4 }, newId))
      expect(result.selectedId).toBe(result.notes[3].id)
    })

    it('every piece stays inside its bar, and only the last one is not tied', () => {
      const result = done(placeAt(sample(), 1, { rest: false, step: 3, dur: 4 }, newId))
      let beat = 0
      for (const note of result.notes) {
        expect(fitsInBar(beat, note.dur)).toBe(true)
        beat += note.dur
      }
      expect(result.notes[1].tied).toBe(true)
      expect(result.notes[2].tied).toBeUndefined()
    })

    it('a rest is cut at the bar line into rests, with no tie', () => {
      const result = done(placeAt(sample(), 3, { rest: true, step: 4, dur: 2 }, newId))
      expect(written(result.notes, 3, 2)).toEqual(['r:1', 'r:1'])
      expect(result.notes.some((x) => x.rest && x.tied)).toBe(false)
    })

    it('a dotted half on beat 3 is a half and a quarter', () => {
      const result = done(placeAt(sample(), 2, { rest: false, step: 3, dur: 3 }, newId))
      expect(written(result.notes, 2, 3)).toEqual(['3:2~', '3:1', '1:1'])
    })

    it('a note that fits is left whole, tied to nothing', () => {
      const result = done(placeAt(sample(), 2, { rest: false, step: 3, dur: 2 }, newId))
      expect(written(result.notes, 2, 2)).toEqual(['3:2', '0:1']) // c and d were written over; e stays
    })

    it('a note written after a tied note lets go of the tie into that spot', () => {
      const notes = [tie(n('a', 3, 2)), n('b', 3, 2), n('c', 0, 4)]
      const result = done(placeAt(notes, 1, { rest: false, step: 3, dur: 1 }, newId))
      expect(result.notes[0].tied).toBeUndefined()
    })
  })

  describe('dotted notes', () => {
    it('a dotted quarter takes a beat and a half, and the eighth after it fills the rest of the two beats', () => {
      const notes = [n('a', 0, 1), n('b', 0, 1), n('c', 0, 1), n('d', 0, 1)]
      const result = done(placeAt(notes, 0, { rest: false, step: 0, dur: 1.5 }, newId))
      expect(shape(result.notes)).toEqual(['n1.5', 'r0.5', 'n1', 'n1']) // what is left of the swallowed beat becomes a rest
    })

    it('a dotted half fits in bar 1 from beat 1 or beat 2, and crosses the bar line from beat 3', () => {
      expect(done(placeAt(sample(), 0, { rest: false, step: 0, dur: 3 }, newId)).notes.filter((x) => x.dur === 3)).toHaveLength(1)
      expect(fitsInBar(1, 3)).toBe(true)
      expect(fitsInBar(2, 3)).toBe(false)
    })

    it('the biggest-first split never leaves a dotted quarter off a beat', () => {
      // A dotted half starting on the "and" of 3 (beat 2.5): an eighth, a quarter, then a dotted quarter in the next bar.
      const notes = [n('a', 0, 2), n('b', 0, 0.5), n('c', 0, 1), n('d', 0, 0.5)]
      const result = done(placeAt(notes, 2, { rest: false, step: 2, dur: 3 }, newId))
      expect(result.notes.slice(2, 5).map((x) => x.dur)).toEqual([0.5, 1, 1.5])
    })
  })

  describe('ties', () => {
    it('toggleTies ties each neighbouring pair of the chosen notes, and keeps them selected', () => {
      const notes = [n('a', 2, 1), n('b', 2, 1), n('c', 2, 1), n('d', 5, 1)]
      const result = done(toggleTies(notes, ['a', 'b', 'c']))
      expect(result.notes.map((x) => x.tied === true)).toEqual([true, true, false, false])
      expect(result.selectedId).toBe('c')
    })

    it('toggleTies unties a run that is tied all the way', () => {
      const notes = [tie(n('a', 2, 1)), tie(n('b', 2, 1)), n('c', 2, 1)]
      const result = done(toggleTies(notes, ['a', 'b', 'c']))
      expect(result.notes.every((x) => x.tied === undefined)).toBe(true)
    })

    it('toggleTies finishes a run that is only partly tied', () => {
      const notes = [tie(n('a', 2, 1)), n('b', 2, 1), n('c', 2, 1)]
      const result = done(toggleTies(notes, ['a', 'b', 'c']))
      expect(result.notes.map((x) => x.tied === true)).toEqual([true, true, false])
    })

    it('toggleTies refuses a single note, different pitches and rests, each with a reason', () => {
      const notes = [n('a', 2, 1), n('b', 3, 1), r('c', 1), n('d', 3, 1)]
      const single = toggleTies(notes, ['a'])
      expect(single).toMatchObject({ ok: false })
      if (!single.ok) expect(single.notice).toMatch(/two or more notes/)
      for (const chosen of [['a', 'b'], ['b', 'c'], ['c', 'd']]) {
        const result = toggleTies(notes, chosen)
        expect(result.ok).toBe(false)
        if (!result.ok) expect(result.notice).toMatch(/same pitch/)
      }
    })

    it('turning a tied note into a rest, or deleting it, takes the tie away', () => {
      const notes = [tie(n('a', 2, 1)), n('b', 2, 1), n('c', 0, 2)]
      expect(done(toggleRests(notes, ['b'])).notes[0].tied).toBeUndefined()
      expect(done(deleteNotes(notes, ['a'])).notes[0].tied).toBeUndefined()
      expect(done(deleteNotes(notes, ['b'])).notes[0].tied).toBeUndefined()
    })

    it('moving the pitch of one note moves everything tied to it, so the tie stays true', () => {
      const notes = [tie(n('a', 2, 1)), tie(n('b', 2, 1)), n('c', 2, 1), n('d', 6, 1)]
      const result = done(shiftPitches(notes, ['b'], 1))
      expect(result.notes.map((x) => x.step)).toEqual([3, 3, 3, 6])
      expect(result.notes.map((x) => x.tied === true)).toEqual([true, true, false, false])
      expect(result.selectedId).toBe('b')
    })

    it('a tied run stops at the top of the range as one', () => {
      const notes = [tie(n('a', 11, 1)), n('b', 11, 1)]
      expect(done(shiftPitches(notes, ['a'], 5)).notes.map((x) => x.step)).toEqual([12, 12])
    })

    it('changing the length of a tied note keeps its ties', () => {
      const notes = [tie(n('a', 2, 1)), tie(n('b', 2, 1)), n('c', 2, 2)]
      const result = done(setDuration(notes, 'b', 0.5, newId))
      expect(result.notes[0].tied).toBe(true)
      expect(result.notes[1]).toMatchObject({ id: 'b', dur: 0.5 })
    })

    it('a tie that would point at a rest is dropped (shorter note, rests behind it)', () => {
      const notes = [tie(n('a', 2, 2)), n('b', 2, 2)]
      const result = done(setDuration(notes, 'a', 1, newId))
      expect(result.notes[0].tied).toBeUndefined() // a is a quarter, followed by a quarter rest
      expect(result.notes[1]).toMatchObject({ rest: true })
    })
  })

  it('does not change the input array', () => {
    const notes = sample()
    const copy = structuredClone(notes)
    placeAt(notes, 1, { rest: false, step: 9, dur: 2 }, newId)
    expect(notes).toEqual(copy)
  })
})

describe('insertLetter (A–G)', () => {
  it('writes after the selection, in the octave nearest the selected note', () => {
    // selected b is step 1 (F4). The nearest G is G4 (step 2), the nearest D is D4 (step -1).
    const g = done(insertLetter(sample(), 'b', 'G', 1, newId))
    expect(g.notes[2].step).toBe(2)
    const d = done(insertLetter(sample(), 'b', 'D', 1, newId))
    expect(d.notes[2].step).toBe(-1)
  })

  it('picks the nearer octave when crossing the C boundary', () => {
    // From B4 (step 4): C is C5 (step 5), not C4 (step -2).
    const notes = [n('b4', 4, 1)]
    expect(done(insertLetter(notes, 'b4', 'C', 1, newId)).notes[1].step).toBe(5)
    // From C5 (step 5): B is B4 (step 4).
    expect(done(insertLetter([n('c5', 5, 1)], 'c5', 'B', 1, newId)).notes[1].step).toBe(4)
  })

  it('selects the new note and uses the given length', () => {
    const result = done(insertLetter([n('a', 0, 1), n('b', 0, 1)], 'b', 'E', 2, newId))
    expect(result.notes).toHaveLength(3)
    expect(result.notes[2].dur).toBe(2)
    expect(result.selectedId).toBe(result.notes[2].id)
  })

  it('appends at the end when nothing is selected', () => {
    const result = done(insertLetter(sample(), null, 'A', 1, newId))
    expect(result.notes).toHaveLength(7)
    expect(result.notes[6].rest).toBe(false)
  })

  it('starts near the middle of the staff when there is nothing to measure from', () => {
    const result = done(insertLetter([], null, 'B', 1, newId))
    expect(result.notes[0].step).toBe(4) // B4
  })

  it('measures from the last real note when a rest is selected', () => {
    const notes = [n('a', 8, 1), r('r', 1)] // F5, then a rest
    const result = done(insertLetter(notes, 'r', 'G', 1, newId))
    expect(result.notes[2].step).toBe(9) // G5, not G4
  })

  it('stays inside the A3–C6 range', () => {
    const top = [n('t', 12, 1)] // C6
    expect(done(insertLetter(top, 't', 'D', 1, newId)).notes[1].step).toBe(6) // D5: D6 would be out of range
    const bottom = [n('l', -4, 1)] // A3
    expect(done(insertLetter(bottom, 'l', 'G', 1, newId)).notes[1].step).toBe(2) // G4: G3 is out of range
  })

  it('writes a note that does not fit in the bar as tied notes over the bar line', () => {
    const notes = [n('a', 0, 1), n('b', 0, 1), n('c', 0, 1), n('d', 0, 1), n('e', 0, 1), n('f', 0, 1), n('g', 0, 1)]
    const result = done(insertLetter(notes, 'g', 'C', 2, newId))
    expect(result.notes.slice(7).map((x) => `${x.dur}${x.tied ? '~' : ''}`)).toEqual(['1~', '1'])
    expect(result.selectedId).toBe(result.notes[8].id)
  })
})

describe('slurs', () => {
  it('toggleSlurs puts one slur over the chosen run, any pitches, and keeps them selected', () => {
    const notes = [n('a', 0, 1), n('b', 3, 1), n('c', 6, 1), n('d', 1, 1)]
    const result = done(toggleSlurs(notes, ['a', 'b', 'c']))
    expect(result.notes.map((x) => x.slurred === true)).toEqual([true, true, false, false])
    expect(result.selectedId).toBe('c')
  })

  it('toggleSlurs takes it away again when the run is slurred all the way, and finishes a partial one', () => {
    const slurred = [slur(n('a', 0, 1)), slur(n('b', 3, 1)), n('c', 6, 1)]
    expect(done(toggleSlurs(slurred, ['a', 'b', 'c'])).notes.every((x) => x.slurred === undefined)).toBe(true)
    const partly = [slur(n('a', 0, 1)), n('b', 3, 1), n('c', 6, 1)]
    expect(done(toggleSlurs(partly, ['a', 'b', 'c'])).notes.map((x) => x.slurred === true)).toEqual([true, true, false])
  })

  it('toggleSlurs refuses one note, and a rest, each with a reason', () => {
    const notes = [n('a', 0, 1), n('b', 3, 1), r('c', 1), n('d', 3, 1)]
    const single = toggleSlurs(notes, ['a'])
    expect(single.ok).toBe(false)
    if (!single.ok) expect(single.notice).toMatch(/two or more notes/)
    const withRest = toggleSlurs(notes, ['b', 'c', 'd'])
    expect(withRest.ok).toBe(false)
    if (!withRest.ok) expect(withRest.notice).toMatch(/not rests/)
  })

  it('a slur and a tie can sit on the same note', () => {
    const notes = [n('a', 2, 1), n('b', 2, 1), n('c', 5, 1)]
    const tied = done(toggleTies(notes, ['a', 'b'])).notes
    const both = done(toggleSlurs(tied, ['a', 'b', 'c'])).notes
    expect(both[0]).toMatchObject({ tied: true, slurred: true })
    expect(both[1]).toMatchObject({ slurred: true })
  })

  it('changing a pitch leaves the slur alone', () => {
    const notes = [slur(n('a', 0, 1)), slur(n('b', 3, 1)), n('c', 6, 1)]
    const result = done(shiftPitches(notes, ['b'], 2))
    expect(result.notes.map((x) => x.slurred === true)).toEqual([true, true, false])
  })

  it('turning a note into a rest breaks the slur there, and deleting does too', () => {
    const notes = [slur(n('a', 0, 1)), slur(n('b', 3, 1)), slur(n('c', 6, 1)), n('d', 1, 1)]
    const rested = done(toggleRests(notes, ['b'])).notes
    expect(rested.map((x) => x.slurred === true)).toEqual([false, false, true, false])
    const deleted = done(deleteNotes(notes, ['c'])).notes
    expect(deleted.map((x) => x.slurred === true)).toEqual([true, false, false, false])
  })

  it('a slurred note that grows past the bar line keeps the slur on its last piece', () => {
    const notes = [n('a', 0, 1), n('b', 1, 1), n('c', 2, 1), slur(n('d', 3, 1)), n('e', 4, 1), n('f', 5, 4)]
    const result = done(setDuration(notes, 'd', 2, newId)) // d is on beat 4: a quarter tied to a quarter in the next bar
    expect(result.notes[3]).toMatchObject({ id: 'd', tied: true })
    expect(result.notes[3].slurred).toBeUndefined()
    expect(result.notes[4].slurred).toBe(true) // the last piece goes on to the next note
  })

  it('a new note written after a slurred note leaves that slur pointing at it', () => {
    const notes = [slur(n('a', 0, 2)), n('b', 3, 2)]
    const result = done(placeAt(notes, 1, { rest: false, step: 6, dur: 2 }, newId))
    expect(result.notes[0].slurred).toBe(true)
  })
})

describe('deleteNotes (one note)', () => {
  it('turns a note into a rest of the same length and keeps it selected', () => {
    const result = done(deleteNotes(sample(), ['b']))
    expect(result.notes[1]).toMatchObject({ id: 'b', rest: true, dur: 1, step: 1 }) // keeps its pitch for "0"
    expect(result.selectedId).toBe('b')
    expect(totalBeats(result.notes)).toBe(6)
  })

  it('really removes the last item and selects the one before it', () => {
    const result = done(deleteNotes(sample(), ['f']))
    expect(ids(result.notes)).toEqual(['a', 'b', 'c', 'd', 'e'])
    expect(result.selectedId).toBe('e')
  })

  it('removes the last item even when it is a rest', () => {
    const result = done(deleteNotes([n('a', 0, 1), r('z', 1)], ['z']))
    expect(ids(result.notes)).toEqual(['a'])
  })

  it('empties the score and selects nothing when the only note goes', () => {
    const result = done(deleteNotes([n('a', 0, 1)], ['a']))
    expect(result.notes).toEqual([])
    expect(result.selectedId).toBeNull()
  })

  it('leaves a rest in the middle alone and says why', () => {
    const result = deleteNotes([n('a', 0, 1), r('mid', 1), n('b', 0, 1)], ['mid'])
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.notice).toMatch(/rest/)
  })

  it('ignores an unknown id silently', () => {
    expect(deleteNotes(sample(), ['nope'])).toEqual({ ok: false, notice: null })
  })
})

describe('shiftPitches (one note)', () => {
  it('moves a note by steps, and by 7 for an octave', () => {
    expect(done(shiftPitches(sample(), ['c'], 1)).notes[2].step).toBe(3)
    expect(done(shiftPitches(sample(), ['c'], -1)).notes[2].step).toBe(1)
    expect(done(shiftPitches(sample(), ['c'], 7)).notes[2].step).toBe(9)
  })

  it('stops at the ends of the range', () => {
    expect(done(shiftPitches([n('a', 10, 1)], ['a'], 7)).notes[0].step).toBe(12) // clamped to C6
    expect(shiftPitches([n('a', 12, 1)], ['a'], 1).ok).toBe(false) // already at the top: nothing to do
    expect(done(shiftPitches([n('a', -3, 1)], ['a'], -7)).notes[0].step).toBe(-4)
  })

  it('does nothing to rests', () => {
    expect(shiftPitches([r('r', 1)], ['r'], 1)).toEqual({ ok: false, notice: null })
  })
})

describe('setDuration', () => {
  it('keeps the note, its id and its pitch', () => {
    const result = done(setDuration(sample(), 'a', 2, newId))
    expect(result.notes[0]).toMatchObject({ id: 'a', step: 0, dur: 2 })
    expect(result.selectedId).toBe('a')
  })

  it('swallows the next note when made longer', () => {
    const result = done(setDuration(sample(), 'a', 2, newId))
    expect(ids(result.notes)).toEqual(['a', 'c', 'd', 'e', 'f'])
  })

  it('leaves rests behind when made shorter', () => {
    const notes = [n('h', 0, 2), n('x', 0, 2)]
    const result = done(setDuration(notes, 'h', 1, newId))
    expect(shape(result.notes)).toEqual(['n1', 'r1', 'n2'])
  })

  it('growing past the bar line splits the note into tied notes and keeps the first one selected', () => {
    const result = done(setDuration(sample(), 'd', 2, newId)) // d is on beat 4
    expect(result.notes.slice(3, 5)).toMatchObject([{ id: 'd', dur: 1, tied: true }, { dur: 1 }])
    expect(result.selectedId).toBe('d')
  })

  it('a dotted length is just another length', () => {
    const result = done(setDuration(sample(), 'a', 1.5, newId))
    expect(shape(result.notes).slice(0, 3)).toEqual(['n1.5', 'r0.5', 'n1'])
  })

  it('does nothing when the length is unchanged', () => {
    expect(setDuration(sample(), 'a', 1, newId)).toEqual({ ok: false, notice: null })
  })

  it('works on rests too', () => {
    const result = done(setDuration([r('r', 1), n('x', 0, 1)], 'r', 2, newId))
    expect(result.notes[0]).toMatchObject({ id: 'r', rest: true, dur: 2 })
  })
})

describe('toggleRests ("0", one note)', () => {
  it('turns a note into a rest and back into the same pitch', () => {
    const rested = done(toggleRests(sample(), ['c']))
    expect(rested.notes[2]).toMatchObject({ rest: true, step: 2 })
    const back = done(toggleRests(rested.notes, ['c']))
    expect(back.notes[2]).toMatchObject({ rest: false, step: 2 })
  })

  it('does not change timing', () => {
    expect(totalBeats(done(toggleRests(sample(), ['c'])).notes)).toBe(6)
  })
})

describe('edits on several notes', () => {
  /** Bar 1: a b c d (quarters). Bar 2: a half note, then two quarters. Bar 3 (open): one quarter. */
  const tune = () => [
    n('a', 0, 1), n('b', 1, 1), n('c', 2, 1), n('d', 3, 1),
    n('e', 4, 2), n('f', 5, 1), r('g', 1),
    n('h', 6, 1),
  ]

  describe('deleteNotes', () => {
    it('turns every chosen note into a rest and keeps their length', () => {
      const result = done(deleteNotes(tune(), ['b', 'c', 'd']))
      expect(shape(result.notes)).toEqual(['n1', 'r1', 'r1', 'r1', 'n2', 'n1', 'r1', 'n1'])
      expect(result.notes.slice(1, 4).map((x) => x.step)).toEqual([1, 2, 3]) // pitches are kept, for "0"
      expect(totalBeats(result.notes)).toBe(9)
    })

    it('leaves rests that are part of the choice as they are', () => {
      const result = done(deleteNotes(tune(), ['f', 'g']))
      expect(shape(result.notes)).toEqual(['n1', 'n1', 'n1', 'n1', 'n2', 'r1', 'r1', 'n1'])
    })

    it('refuses a choice of nothing but rests in the middle', () => {
      const notes = [n('a', 0, 1), r('x', 1), r('y', 1), n('b', 0, 1)]
      const result = deleteNotes(notes, ['x', 'y'])
      expect(result.ok).toBe(false)
      if (!result.ok) expect(result.notice).toMatch(/rest/)
    })

    it('removes the rests it leaves at the end of the score, and selects the note before them', () => {
      const result = done(deleteNotes(tune(), ['f', 'g', 'h']))
      expect(ids(result.notes)).toEqual(['a', 'b', 'c', 'd', 'e'])
      expect(result.selectedId).toBe('e')
    })

    it('keeps rests it did not touch, even when they sit just before the removed tail', () => {
      const result = done(deleteNotes(tune(), ['h']))
      expect(ids(result.notes)).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g'])
    })

    it('empties the score when everything is chosen', () => {
      const all = tune().map((x) => x.id)
      const result = done(deleteNotes(tune(), all))
      expect(result.notes).toEqual([])
      expect(result.selectedId).toBeNull()
    })

    it('ignores ids that are not in the score', () => {
      expect(deleteNotes(tune(), ['nope'])).toEqual({ ok: false, notice: null })
      expect(shape(done(deleteNotes(tune(), ['b', 'nope'])).notes)[1]).toBe('r1')
    })
  })

  describe('shiftPitches', () => {
    it('moves every chosen note by the same amount, and skips rests', () => {
      const result = done(shiftPitches(tune(), ['e', 'f', 'g'], 2))
      expect(result.notes.map((x) => x.step)).toEqual([0, 1, 2, 3, 6, 7, 4, 6]) // the rest g keeps 4 (B4)
      expect(result.notes[6].rest).toBe(true)
    })

    it('leaves notes outside the choice alone', () => {
      const result = done(shiftPitches(tune(), ['b', 'c'], -1))
      expect(result.notes.map((x) => x.step)).toEqual([0, 0, 1, 3, 4, 5, 4, 6])
    })

    it('stops the whole group when its top note reaches C6, so the tune keeps its shape', () => {
      const notes = [n('a', 8, 1), n('b', 10, 1), n('c', 11, 1)]
      const result = done(shiftPitches(notes, ['a', 'b', 'c'], 7))
      expect(result.notes.map((x) => x.step)).toEqual([9, 11, 12]) // all moved by 1, not squashed onto C6
    })

    it('stops the whole group when its bottom note reaches A3', () => {
      const notes = [n('a', -3, 1), n('b', 0, 1), n('c', 5, 1)]
      const result = done(shiftPitches(notes, ['a', 'b', 'c'], -7))
      expect(result.notes.map((x) => x.step)).toEqual([-4, -1, 4])
    })

    it('does nothing once any chosen note is already at the limit', () => {
      expect(shiftPitches([n('a', 12, 1), n('b', 3, 1)], ['a', 'b'], 1).ok).toBe(false)
      expect(shiftPitches([n('a', -4, 1), n('b', 3, 1)], ['a', 'b'], -1).ok).toBe(false)
    })

    it('does nothing when only rests are chosen', () => {
      expect(shiftPitches(tune(), ['g'], 1)).toEqual({ ok: false, notice: null })
    })

    it('reports a chosen note as the result, so the selection can stay as it is', () => {
      expect(done(shiftPitches(tune(), ['b', 'c'], 1)).selectedId).toBe('c')
    })
  })

  describe('toggleRests', () => {
    it('turns a choice of notes into rests', () => {
      const result = done(toggleRests(tune(), ['a', 'b', 'c']))
      expect(shape(result.notes).slice(0, 4)).toEqual(['r1', 'r1', 'r1', 'n1'])
    })

    it('turns a choice of nothing but rests back into notes', () => {
      const rested = done(toggleRests(tune(), ['a', 'b'])).notes
      const back = done(toggleRests(rested, ['a', 'b'])).notes
      expect(back.slice(0, 2)).toEqual(tune().slice(0, 2))
    })

    it('makes everything a rest when the choice mixes notes and rests', () => {
      const result = done(toggleRests(tune(), ['f', 'g']))
      expect(shape(result.notes).slice(5, 7)).toEqual(['r1', 'r1'])
    })

    it('never changes the timing', () => {
      const all = tune().map((x) => x.id)
      expect(totalBeats(done(toggleRests(tune(), all)).notes)).toBe(9)
    })
  })
})

describe('adjacentId', () => {
  const notes = sample()
  it('moves to the previous and next note', () => {
    expect(adjacentId(notes, 'c', 1)).toBe('d')
    expect(adjacentId(notes, 'c', -1)).toBe('b')
  })
  it('stops at both ends', () => {
    expect(adjacentId(notes, 'a', -1)).toBe('a')
    expect(adjacentId(notes, 'f', 1)).toBe('f')
  })
  it('with nothing selected, → picks the first and ← the last', () => {
    expect(adjacentId(notes, null, 1)).toBe('a')
    expect(adjacentId(notes, null, -1)).toBe('f')
  })
  it('is null for an empty score', () => {
    expect(adjacentId([], null, 1)).toBeNull()
  })
})

describe('beatsBefore', () => {
  it('adds up the notes before an index', () => {
    expect(beatsBefore([n('a', 0, 2), n('b', 0, 0.5), n('c', 0, 1)], 2)).toBe(2.5)
    expect(beatsBefore([], 0)).toBe(0)
  })
})

describe('the bar-line rule holds after any sequence of edits', () => {
  /** Every note inside one bar, every bar except the last one exactly full, and every tie between neighbouring notes of one pitch. Plain loop: it runs after every edit. */
  function problem(notes: readonly Note[]): string | null {
    let beat = 0
    for (let i = 0; i < notes.length; i++) {
      const note = notes[i]
      if (!fitsInBar(beat, note.dur)) return `note ${i} (${note.dur} beats at ${beat}) crosses a bar line`
      if (note.step < -4 || note.step > 12) return `note ${i} is out of range`
      const next = notes[i + 1]
      if (note.tied && (!next || note.rest || next.rest || next.step !== note.step)) return `note ${i} is tied to something it cannot be`
      if (note.slurred && (!next || note.rest || next.rest)) return `note ${i} is slurred to something it cannot be`
      beat += note.dur
    }
    return null
  }

  // Small deterministic random-number generator so a failure can be reproduced.
  function rng(seed: number) {
    let s = seed
    return () => {
      s = (s * 1664525 + 1013904223) % 4294967296
      return s / 4294967296
    }
  }

  it('survives 3000 random edits on the seed score', () => {
    const random = rng(42)
    const pick = <T,>(items: readonly T[]) => items[Math.floor(random() * items.length)]
    const durs: Duration[] = [0.5, 1, 1.5, 2, 3, 4]
    let notes: Note[] = structuredClone(maryHadALittleLamb.notes)
    expect(problem(notes)).toBeNull()

    /** A random run of one to eight neighbouring notes, like a Shift+click selection. */
    const span = () => {
      const from = Math.floor(random() * notes.length)
      return notes.slice(from, from + 1 + Math.floor(random() * 8)).map((x) => x.id)
    }

    let ties = 0
    let slurs = 0
    for (let i = 0; i < 3000; i++) {
      const target = notes.length ? pick(notes) : null
      let result: EditResult
      switch (Math.floor(random() * 9)) {
        case 0:
          result = placeAt(notes, Math.floor(random() * (notes.length + 1)), { rest: random() < 0.3, step: Math.floor(random() * 17) - 4, dur: pick(durs) }, newId)
          break
        case 1:
          result = target ? setDuration(notes, target.id, pick(durs), newId) : { ok: false, notice: null }
          break
        case 2:
          result = target ? deleteNotes(notes, span()) : { ok: false, notice: null }
          break
        case 3:
          result = insertLetter(notes, target?.id ?? null, pick(['A', 'B', 'C', 'D', 'E', 'F', 'G'] as const), pick(durs), newId)
          break
        case 4:
          result = target ? toggleRests(notes, span()) : { ok: false, notice: null }
          break
        case 5:
          result = target ? shiftPitches(notes, span(), pick([-7, -1, 1, 7])) : { ok: false, notice: null }
          break
        case 6:
          result = target ? toggleTies(notes, span()) : { ok: false, notice: null }
          break
        case 7:
          result = target ? toggleSlurs(notes, span()) : { ok: false, notice: null }
          break
        default:
          result = placeAt(notes, notes.length, { rest: false, step: 2, dur: pick(durs) }, newId)
      }
      if (result.ok) {
        notes = result.notes
        ties += notes.filter((x) => x.tied).length
        slurs += notes.filter((x) => x.slurred).length
        const wrong = problem(notes)
        if (wrong !== null) throw new Error(`after edit ${i}: ${wrong}`)
        if (notes.length > 600) notes = notes.slice(0, 300) // keep the run quick: the open end is what matters
      }
    }
    expect(ties).toBeGreaterThan(0) // the run really did make some ties and slurs
    expect(slurs).toBeGreaterThan(0)
  })
})

describe('labels', () => {
  const labelled = (): Note[] => [{ ...n('a', 0, 1), label: '1' }, n('b', 2, 1), r('c', 2)]
  const done = (result: EditResult): Note[] => {
    if (!result.ok) throw new Error('refused')
    return result.notes
  }

  it('writes a label on one note and leaves the others alone', () => {
    const notes = done(setLabel(labelled(), 'b', 'mf'))
    expect(notes.map((x) => x.label)).toEqual(['1', 'mf', undefined])
  })

  it('tidies what was typed', () => {
    expect(done(setLabel(labelled(), 'b', '  la   la '))[1].label).toBe('la la')
    expect(done(setLabel(labelled(), 'b', 'x'.repeat(40)))[1].label).toBe('x'.repeat(12))
  })

  it('takes the label away when nothing is left of it, without leaving an empty property behind', () => {
    const notes = done(setLabel(labelled(), 'a', '   '))
    expect(notes[0]).not.toHaveProperty('label')
  })

  it('can label a rest', () => {
    expect(done(setLabel(labelled(), 'c', 'breathe'))[2].label).toBe('breathe')
  })

  it('does nothing (and says nothing) when the label would not change, or the note is not there', () => {
    expect(setLabel(labelled(), 'a', '1')).toEqual({ ok: false, notice: null })
    expect(setLabel(labelled(), 'b', '')).toEqual({ ok: false, notice: null })
    expect(setLabel(labelled(), 'zzz', 'x')).toEqual({ ok: false, notice: null })
  })

  it('does not change the notes it was given', () => {
    const before = labelled()
    setLabel(before, 'b', 'x')
    expect(before).toEqual(labelled())
  })

  it('keeps the label on a note whose length changes (on the first piece when it splits over a bar line)', () => {
    const bar = [n('a', 0, 2), { ...n('b', 2, 2), label: 'x' }, n('c', 0, 4)] // b is the half note on beat 3
    const longer = done(setDuration(bar, 'b', 4, newId))
    expect(longer[1]).toMatchObject({ id: 'b', dur: 2, label: 'x', tied: true }) // a whole note from beat 3 = two tied halves
    expect(longer[2].label).toBeUndefined()
    const shorter = done(setDuration(bar, 'b', 1, newId))
    expect(shorter[1]).toMatchObject({ id: 'b', dur: 1, label: 'x' })
  })

  it('keeps the label when a note becomes a rest with 0, and when it is moved to another pitch', () => {
    expect(done(toggleRests(labelled(), ['a']))[0]).toMatchObject({ rest: true, label: '1' })
    expect(done(shiftPitches(labelled(), ['a'], 1))[0]).toMatchObject({ step: 1, label: '1' })
  })

  it('loses it when the note is deleted, and when another note is written over it', () => {
    expect(done(deleteNotes(labelled(), ['a']))[0]).toMatchObject({ rest: true })
    expect(done(deleteNotes(labelled(), ['a']))[0]).not.toHaveProperty('label')
    const over = done(placeAt(labelled(), 0, { rest: false, step: 5, dur: 1 }, newId))
    expect(over[0].label).toBeUndefined()
  })
})
