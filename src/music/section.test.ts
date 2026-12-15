import { describe, expect, it } from 'vitest'
import { describeSection, sameRange, sectionOfIds, sectionSurvives } from '@/music/section'
import type { Duration, Note } from '@/music/types'

const n = (id: string, dur: Duration = 1, step = 0): Note => ({ id, rest: false, step, dur })
/** a b c d | e f g h : eight quarters, two bars. */
const eight = (): Note[] => 'abcdefgh'.split('').map((id) => n(id))

describe('sectionOfIds', () => {
  it('covers the notes from the start of the first to the end of the last', () => {
    expect(sectionOfIds(eight(), ['c', 'd', 'e'])).toEqual({ from: 2, to: 5 })
  })

  it('counts the length of each note', () => {
    const notes = [n('a', 2), n('b', 0.5), n('c', 0.5), n('d', 4)]
    expect(sectionOfIds(notes, ['b', 'c'])).toEqual({ from: 2, to: 3 })
    expect(sectionOfIds(notes, ['d'])).toEqual({ from: 3, to: 7 })
  })

  it('is one note for one id, and does not care what order the ids come in', () => {
    expect(sectionOfIds(eight(), ['f'])).toEqual({ from: 5, to: 6 })
    expect(sectionOfIds(eight(), ['e', 'c'])).toEqual({ from: 2, to: 5 })
  })

  it('is null when none of the ids is in the score', () => {
    expect(sectionOfIds(eight(), [])).toBeNull()
    expect(sectionOfIds(eight(), ['zzz'])).toBeNull()
    expect(sectionOfIds([], ['a'])).toBeNull()
  })
})

describe('sectionSurvives', () => {
  const section = { from: 2, to: 5 } // c d e

  it('stays when only a pitch changes, anywhere', () => {
    const after = eight().map((note) => (note.id === 'a' || note.id === 'd' ? { ...note, step: 4 } : note))
    expect(sectionSurvives(eight(), after, section)).toBe(true)
  })

  it('stays when notes are added after the section', () => {
    expect(sectionSurvives(eight(), [...eight(), n('x')], section)).toBe(true)
    expect(sectionSurvives(eight(), eight().slice(0, 5), section)).toBe(true) // and when the music after it is deleted
  })

  it('goes when a note before or inside it changes length', () => {
    const longer = (id: string) => eight().map((note) => (note.id === id ? { ...note, dur: 2 as Duration } : note))
    expect(sectionSurvives(eight(), longer('a'), section)).toBe(false)
    expect(sectionSurvives(eight(), longer('d'), section)).toBe(false)
  })

  it('goes when a note is inserted before it, even one of the same length, or taken out of it', () => {
    expect(sectionSurvives(eight(), [n('x'), ...eight()], section)).toBe(false)
    expect(sectionSurvives(eight(), eight().filter((note) => note.id !== 'd'), section)).toBe(false)
  })

  it('goes when a different note is written over one of its notes', () => {
    const after = eight().map((note) => (note.id === 'd' ? n('new-d') : note))
    expect(sectionSurvives(eight(), after, section)).toBe(false)
  })

  it('stays when notes become rests (a delete in the middle does that), because the beats are the same', () => {
    const after = eight().map((note) => (note.id === 'd' ? { ...note, rest: true } : note))
    expect(sectionSurvives(eight(), after, section)).toBe(true)
  })

  it('goes when the music is cut short inside the section', () => {
    expect(sectionSurvives(eight(), eight().slice(0, 4), section)).toBe(false)
  })

  it('does not mind a change to the note right after the section', () => {
    const after = eight().map((note) => (note.id === 'f' ? { ...note, dur: 2 as Duration } : note))
    expect(sectionSurvives(eight(), after, section)).toBe(true)
  })
})

describe('describeSection / sameRange', () => {
  it('names the bar, or the bars, the section is in', () => {
    expect(describeSection({ from: 0, to: 1 })).toBe('bar 1')
    expect(describeSection({ from: 4, to: 8 })).toBe('bar 2') // a whole bar ends on the next bar line, not in the next bar
    expect(describeSection({ from: 2, to: 5 })).toBe('bars 1–2')
    expect(describeSection({ from: 8, to: 16 })).toBe('bars 3–4')
  })

  it('compares ranges by value', () => {
    expect(sameRange({ from: 1, to: 2 }, { from: 1, to: 2 })).toBe(true)
    expect(sameRange({ from: 1, to: 2 }, { from: 1, to: 3 })).toBe(false)
    expect(sameRange(null, null)).toBe(true)
    expect(sameRange(null, { from: 1, to: 2 })).toBe(false)
  })
})
