import { describe, expect, it } from 'vitest'
import { describeNote, describeSelection } from '@/music/describe'
import { maryHadALittleLamb } from '@/music/seed'
import type { Note } from '@/music/types'

describe('describeNote', () => {
  const { notes } = maryHadALittleLamb
  const at = (index: number) => notes[index].id

  it('names the pitch, length, bar and beat', () => {
    expect(describeNote(notes, at(0))).toBe('E4 quarter note · bar 1, beat 1')
    expect(describeNote(notes, at(11))).toBe('G4 quarter note · bar 4, beat 2') // the example from CLAUDE.md
  })

  it('describes half and whole notes', () => {
    expect(describeNote(notes, at(6))).toBe('E4 half note · bar 2, beat 3')
    expect(describeNote(notes, at(12))).toBe('G4 half note · bar 4, beat 3')
    expect(describeNote(notes, at(25))).toBe('C4 whole note · bar 8, beat 1')
  })

  it('describes rests without a pitch', () => {
    expect(describeNote(notes, at(20))).toBe('Quarter rest · bar 6, beat 4')
  })

  it('shows eighth-note offbeats as halves', () => {
    const eighths = [
      { id: 'a', rest: false, step: 0, dur: 0.5 as const },
      { id: 'b', rest: false, step: 2, dur: 0.5 as const },
    ]
    expect(describeNote(eighths, 'b')).toBe('G4 eighth note · bar 1, beat 1.5')
  })

  it('is null when nothing is selected or the id is unknown', () => {
    expect(describeNote(notes, null)).toBeNull()
    expect(describeNote(notes, 'nope')).toBeNull()
  })
})

describe('describeSelection', () => {
  const notes = maryHadALittleLamb.notes
  const range = (from: number, to: number) => notes.slice(from, to + 1).map((n) => n.id)

  it('describes one note in full, like describeNote', () => {
    expect(describeSelection(notes, [notes[11].id])).toBe('G4 quarter note · bar 4, beat 2')
  })

  it('counts a run inside one bar', () => {
    expect(describeSelection(notes, range(0, 3))).toBe('4 notes selected · bar 1')
  })

  it('names the first and last bar of a longer run', () => {
    expect(describeSelection(notes, range(4, 11))).toBe('8 notes selected · bars 2–4')
  })

  it('counts rests separately', () => {
    // items 18-20 are bar 6's three quarters; item 20 is the quarter rest on beat 4
    expect(describeSelection(notes, range(18, 20))).toBe('2 notes, 1 rest selected · bar 6')
  })

  it('handles the whole score', () => {
    expect(describeSelection(notes, range(0, notes.length - 1))).toBe('25 notes, 1 rest selected · bars 1–8')
  })

  it('is null for nothing, or for ids that are not in the score', () => {
    expect(describeSelection(notes, [])).toBeNull()
    expect(describeSelection(notes, ['nope', 'nada'])).toBeNull()
  })
})

describe('slurred notes', () => {
  it('says when a note is slurred to the next, and when it is tied as well', () => {
    const notes: Note[] = [
      { id: 'a', rest: false, step: 0, dur: 1, slurred: true },
      { id: 'b', rest: false, step: 2, dur: 1, tied: true, slurred: true },
      { id: 'c', rest: false, step: 2, dur: 1 },
    ]
    expect(describeNote(notes, 'a')).toBe('E4 quarter note · bar 1, beat 1 · slurred to the next note')
    expect(describeNote(notes, 'b')).toBe('G4 quarter note · bar 1, beat 2 · tied to the next note · slurred to the next note')
  })
})

describe('dotted and tied notes', () => {
  it('names a dotted note', () => {
    const notes: Note[] = [{ id: 'a', rest: false, step: 2, dur: 1.5 }, { id: 'b', rest: true, step: 4, dur: 3 }]
    expect(describeNote(notes, 'a')).toBe('G4 dotted quarter note · bar 1, beat 1')
    expect(describeNote(notes, 'b')).toBe('Dotted half rest · bar 1, beat 2.5')
  })

  it('says when a note is tied to the next', () => {
    const notes: Note[] = [{ id: 'a', rest: false, step: 2, dur: 2, tied: true }, { id: 'b', rest: false, step: 2, dur: 2 }]
    expect(describeNote(notes, 'a')).toBe('G4 half note · bar 1, beat 1 · tied to the next note')
    expect(describeNote(notes, 'b')).toBe('G4 half note · bar 1, beat 3')
  })
})

describe('labelled notes', () => {
  it('says what the label is', () => {
    const notes: Note[] = [
      { id: 'a', rest: false, step: 0, dur: 1, label: '3' },
      { id: 'b', rest: true, step: 0, dur: 1, label: 'breathe' },
    ]
    expect(describeNote(notes, 'a')).toBe('E4 quarter note · bar 1, beat 1 · label “3”')
    expect(describeNote(notes, 'b')).toBe('Quarter rest · bar 1, beat 2 · label “breathe”')
  })
})
