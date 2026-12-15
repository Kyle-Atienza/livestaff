import { describe, expect, it } from 'vitest'
import { maryHadALittleLamb } from '@/music/seed'
import { MAX_NOTES, parseScore } from '@/music/validate'

/** What the seed score looks like after a trip through JSON, which is how it travels. */
const wire = () => JSON.parse(JSON.stringify(maryHadALittleLamb)) as Record<string, unknown>
const withNotes = (notes: unknown) => ({ ...wire(), notes })
const note = (over: Record<string, unknown> = {}) => ({ id: 'n1', rest: false, step: 2, dur: 1, ...over })

describe('parseScore', () => {
  it('accepts the seed score as it comes off the wire, unchanged', () => {
    expect(parseScore(wire())).toEqual(maryHadALittleLamb)
  })

  it('accepts an empty score (the teacher cleared everything)', () => {
    expect(parseScore(withNotes([]))?.notes).toEqual([])
  })

  it('drops properties it does not know about', () => {
    const parsed = parseScore({ ...wire(), evil: '<script>', notes: [{ ...note(), extra: 1 }] })
    expect(parsed).toEqual({ ...maryHadALittleLamb, notes: [note()] })
  })

  it.each([
    ['null', null],
    ['a string', 'score'],
    ['an array', []],
    ['a number', 42],
  ])('rejects %s', (_name, value) => {
    expect(parseScore(value)).toBeNull()
  })

  it('rejects a missing or oversized title', () => {
    expect(parseScore({ ...wire(), title: undefined })).toBeNull()
    expect(parseScore({ ...wire(), title: 42 })).toBeNull()
    expect(parseScore({ ...wire(), title: 'x'.repeat(201) })).toBeNull()
  })

  it('rejects a time signature other than 4/4', () => {
    expect(parseScore({ ...wire(), timeSignature: [3, 4] })).toBeNull()
    expect(parseScore({ ...wire(), timeSignature: undefined })).toBeNull()
  })

  it('rejects a tempo outside 40–200, or one that is not a number', () => {
    expect(parseScore({ ...wire(), bpm: 39 })).toBeNull()
    expect(parseScore({ ...wire(), bpm: 201 })).toBeNull()
    expect(parseScore({ ...wire(), bpm: '100' })).toBeNull()
    expect(parseScore({ ...wire(), bpm: null })).toBeNull() // NaN and Infinity travel as null in JSON
  })

  it('rejects notes that are not a list, or are far too many', () => {
    expect(parseScore(withNotes('nope'))).toBeNull()
    expect(parseScore(withNotes(Array.from({ length: MAX_NOTES + 1 }, (_, i) => note({ id: `n${i}` }))))).toBeNull()
    expect(parseScore(withNotes(Array.from({ length: MAX_NOTES }, (_, i) => note({ id: `n${i}` }))))).not.toBeNull()
  })

  it.each([
    ['no id', note({ id: undefined })],
    ['an empty id', note({ id: '' })],
    ['a very long id', note({ id: 'x'.repeat(65) })],
    ['a numeric id', note({ id: 7 })],
    ['rest as a string', note({ rest: 'false' })],
    ['a fractional step', note({ step: 1.5 })],
    ['a step below A3', note({ step: -5 })],
    ['a step above C6', note({ step: 13 })],
    ['a string step', note({ step: '2' })],
    ['a 2.5-beat duration', note({ dur: 2.5 })],
    ['a dotted eighth', note({ dur: 0.75 })],
    ['a dotted whole', note({ dur: 6 })],
    ['a tie that is not a boolean', note({ tied: 'yes' })],
    ['a slur that is not a boolean', note({ slurred: 1 })],
    ['a zero duration', note({ dur: 0 })],
    ['a string duration', note({ dur: '1' })],
    ['null instead of a note', null],
  ])('rejects a note with %s', (_name, bad) => {
    expect(parseScore(withNotes([note({ id: 'ok' }), bad]))).toBeNull()
  })

  it('rejects duplicate ids', () => {
    expect(parseScore(withNotes([note(), note()]))).toBeNull()
  })

  it('accepts every legal duration and the edges of the pitch range', () => {
    const notes = [0.5, 1, 2, 4].map((dur, i) => note({ id: `d${i}`, dur }))
    notes.push(note({ id: 'low', step: -4 }), note({ id: 'high', step: 12 }))
    expect(parseScore(withNotes(notes))?.notes).toHaveLength(6)
  })
})

describe('dotted lengths and ties', () => {
  const good = (notes: unknown[]) => parseScore(withNotes(notes))

  it('accepts a dotted quarter and a dotted half', () => {
    const score = good([note({ id: 'a', dur: 1.5 }), note({ id: 'b', dur: 3 })])
    expect(score?.notes.map((x) => x.dur)).toEqual([1.5, 3])
  })

  it('keeps a tie between two notes of one pitch', () => {
    const score = good([note({ id: 'a', step: 2, tied: true }), note({ id: 'b', step: 2 })])
    expect(score?.notes[0].tied).toBe(true)
    expect(score?.notes[1].tied).toBeUndefined()
  })

  it('drops a tie that points at nothing, at a rest or at another pitch', () => {
    const score = good([
      note({ id: 'a', step: 2, tied: true }),
      note({ id: 'b', step: 3, tied: true }),
      note({ id: 'c', rest: true }),
      note({ id: 'd', step: 3, tied: true }),
    ])
    expect(score?.notes.map((x) => x.tied)).toEqual([undefined, undefined, undefined, undefined])
  })

  it('treats tied: false as no tie', () => {
    const score = good([note({ id: 'a', tied: false }), note({ id: 'b' })])
    expect(score?.notes[0]).not.toHaveProperty('tied')
  })
})

describe('slurs', () => {
  const good = (notes: unknown[]) => parseScore(withNotes(notes))

  it('keeps a slur between two notes of any pitch', () => {
    const score = good([note({ id: 'a', step: 2, slurred: true }), note({ id: 'b', step: 9 })])
    expect(score?.notes[0].slurred).toBe(true)
    expect(score?.notes[1].slurred).toBeUndefined()
  })

  it('keeps a tie and a slur on the same note', () => {
    const score = good([note({ id: 'a', step: 2, tied: true, slurred: true }), note({ id: 'b', step: 2 })])
    expect(score?.notes[0]).toMatchObject({ tied: true, slurred: true })
  })

  it('drops a slur that points at nothing or at a rest, and treats slurred: false as none', () => {
    const score = good([
      note({ id: 'a', slurred: true }), // to a rest
      note({ id: 'b', rest: true }),
      note({ id: 'c', rest: true, slurred: true }), // from a rest
      note({ id: 'd', slurred: false }),
      note({ id: 'e', slurred: true }), // to nothing
    ])
    expect(score?.notes.map((x) => x.slurred)).toEqual([undefined, undefined, undefined, undefined, undefined])
    expect(score?.notes[3]).not.toHaveProperty('slurred')
  })
})

describe('labels', () => {
  const good = (notes: unknown[]) => parseScore(withNotes(notes))

  it('keeps a label, and leaves the property out of a note that has none', () => {
    const score = good([note({ id: 'a', label: '3' }), note({ id: 'b' })])
    expect(score?.notes[0].label).toBe('3')
    expect(score?.notes[1]).not.toHaveProperty('label')
  })

  it('tidies it, and drops one that is only spaces', () => {
    const score = good([note({ id: 'a', label: '  la   la ' }), note({ id: 'b', label: '   ' }), note({ id: 'c', label: '' })])
    expect(score?.notes.map((x) => x.label)).toEqual(['la la', undefined, undefined])
    expect(score?.notes[1]).not.toHaveProperty('label')
  })

  it('keeps a label on a rest', () => {
    expect(good([note({ id: 'a', rest: true, label: 'breathe' })])?.notes[0].label).toBe('breathe')
  })

  it.each([
    ['a number', 3],
    ['an object', { text: 'x' }],
    ['null', null],
    ['too long', 'x'.repeat(13)],
  ])('rejects the score when a label is %s', (_name, label) => {
    expect(good([note({ label })])).toBeNull()
  })

  it('keeps text that looks like markup as plain text (it is only ever drawn as text)', () => {
    expect(good([note({ label: '<b>hi</b>' })])?.notes[0].label).toBe('<b>hi</b>')
  })
})
