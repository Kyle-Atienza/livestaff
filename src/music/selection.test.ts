import { describe, expect, it } from 'vitest'
import { allRange, idsInBeats, rangeIds, selectionAfterEdit } from '@/music/selection'
import type { Note } from '@/music/types'

const note = (id: string): Note => ({ id, rest: false, step: 0, dur: 1 })
const notes = ['a', 'b', 'c', 'd', 'e'].map(note)

describe('rangeIds', () => {
  it('is just the note when anchor and focus are the same', () => {
    expect(rangeIds(notes, 'c', 'c')).toEqual(['c'])
  })

  it('runs from anchor to focus, inclusive, in score order', () => {
    expect(rangeIds(notes, 'b', 'd')).toEqual(['b', 'c', 'd'])
  })

  it('works backwards too: the order is still the score order', () => {
    expect(rangeIds(notes, 'd', 'b')).toEqual(['b', 'c', 'd'])
  })

  it('is empty with nothing selected', () => {
    expect(rangeIds(notes, null, null)).toEqual([])
    expect(rangeIds(notes, 'a', null)).toEqual([])
  })

  it('falls back to the focus alone when the anchor is gone', () => {
    expect(rangeIds(notes, 'gone', 'c')).toEqual(['c'])
    expect(rangeIds(notes, null, 'c')).toEqual(['c'])
  })

  it('is empty when the focus is gone', () => {
    expect(rangeIds(notes, 'a', 'gone')).toEqual([])
  })
})

describe('allRange', () => {
  it('spans the first note to the last', () => {
    expect(allRange(notes)).toEqual({ anchorId: 'a', focusId: 'e' })
    expect(rangeIds(notes, 'a', 'e')).toEqual(['a', 'b', 'c', 'd', 'e'])
  })

  it('is null for an empty score', () => {
    expect(allRange([])).toBeNull()
  })
})

describe('selectionAfterEdit', () => {
  const range = { anchorId: 'b', focusId: 'd' }

  it('keeps the whole range when the edit reports a note from inside it', () => {
    expect(selectionAfterEdit(notes, notes, range, 'd')).toEqual(range)
    expect(selectionAfterEdit(notes, notes, range, 'c')).toEqual(range)
  })

  it('keeps which end is the anchor (a range chosen right to left stays that way)', () => {
    const backwards = { anchorId: 'd', focusId: 'b' }
    expect(selectionAfterEdit(notes, notes, backwards, 'c')).toEqual(backwards)
  })

  it('collapses onto a brand-new note', () => {
    const after = [...notes, note('new')]
    expect(selectionAfterEdit(notes, after, range, 'new')).toEqual({ anchorId: 'new', focusId: 'new' })
  })

  it('collapses onto the note before a removed tail', () => {
    const after = notes.slice(0, 3)
    expect(selectionAfterEdit(notes, after, { anchorId: 'd', focusId: 'e' }, 'c')).toEqual({ anchorId: 'c', focusId: 'c' })
  })

  it('collapses when an end of the range no longer exists', () => {
    const after = notes.filter((n) => n.id !== 'b')
    expect(selectionAfterEdit(notes, after, range, 'c')).toEqual({ anchorId: 'c', focusId: 'c' })
  })

  it('selects nothing when the edit selects nothing', () => {
    expect(selectionAfterEdit(notes, [], { anchorId: 'a', focusId: 'e' }, null)).toEqual({ anchorId: null, focusId: null })
  })
})

describe('idsInBeats', () => {
  const mixed: Note[] = [
    { id: 'a', rest: false, step: 0, dur: 2 },
    { id: 'b', rest: false, step: 0, dur: 0.5 },
    { id: 'c', rest: false, step: 0, dur: 0.5 },
    { id: 'd', rest: true, step: 0, dur: 1 },
    { id: 'e', rest: false, step: 0, dur: 4 },
  ]

  it('is the notes that start inside the stretch, in order', () => {
    expect(idsInBeats(mixed, { from: 2, to: 4 })).toEqual(['b', 'c', 'd'])
    expect(idsInBeats(mixed, { from: 0, to: 2 })).toEqual(['a'])
    expect(idsInBeats(mixed, { from: 4, to: 8 })).toEqual(['e'])
  })

  it('leaves out a note that starts at the end of the stretch, and one that began before it', () => {
    expect(idsInBeats(mixed, { from: 1, to: 2.5 })).toEqual(['b'])
  })

  it('is empty past the end of the music', () => {
    expect(idsInBeats(mixed, { from: 20, to: 24 })).toEqual([])
    expect(idsInBeats([], { from: 0, to: 4 })).toEqual([])
  })
})
