import { describe, expect, it } from 'vitest'
import { canTieTo, chainIds, tidyTies, tieAction, untied } from '@/music/ties'
import type { Duration, Note } from '@/music/types'

const n = (id: string, step: number, dur: Duration = 1, tied = false): Note => ({ id, rest: false, step, dur, ...(tied ? { tied: true as const } : {}) })
const r = (id: string, dur: Duration = 1): Note => ({ id, rest: true, step: 4, dur })

describe('canTieTo', () => {
  it('needs two real notes at the same pitch', () => {
    expect(canTieTo(n('a', 2), n('b', 2))).toBe(true)
    expect(canTieTo(n('a', 2), n('b', 3))).toBe(false)
    expect(canTieTo(n('a', 2), r('b'))).toBe(false)
    expect(canTieTo(r('a'), n('b', 4))).toBe(false)
    expect(canTieTo(n('a', 2), undefined)).toBe(false)
  })
})

describe('tidyTies', () => {
  it('keeps a good tie and returns the very same array when nothing changes', () => {
    const notes = [n('a', 2, 1, true), n('b', 2), n('c', 5)]
    expect(tidyTies(notes)).toBe(notes)
  })

  it('drops a tie to nothing, to a rest, from a rest, and to another pitch', () => {
    const notes = [
      n('a', 2, 1, true), // → b: another pitch
      n('b', 3, 1, true), // → rest
      r('c'),
      { ...r('d'), tied: true as const }, // a rest cannot be tied
      n('e', 1, 1, true), // → nothing
    ]
    const tidy = tidyTies(notes)
    expect(tidy.map((x) => x.tied)).toEqual([undefined, undefined, undefined, undefined, undefined])
    expect(tidy.map((x) => x.id)).toEqual(['a', 'b', 'c', 'd', 'e'])
  })

  it('does not change the notes it is given', () => {
    const notes = [n('a', 2, 1, true), n('b', 3)]
    tidyTies(notes)
    expect(notes[0].tied).toBe(true)
  })
})

describe('untied', () => {
  it('drops the key, and leaves an untied note as it is', () => {
    expect('tied' in untied(n('a', 2, 1, true))).toBe(false)
    const plain = n('a', 2)
    expect(untied(plain)).toBe(plain)
  })
})

describe('chainIds', () => {
  const notes = [n('a', 2), n('b', 2, 1, true), n('c', 2, 1, true), n('d', 2), n('e', 5)]

  it('is the whole tied run, whichever note of it you ask about', () => {
    // a is not tied to b (a has no tie), so the run is b c d
    expect(chainIds(notes, 'b')).toEqual(['b', 'c', 'd'])
    expect(chainIds(notes, 'c')).toEqual(['b', 'c', 'd'])
    expect(chainIds(notes, 'd')).toEqual(['b', 'c', 'd'])
  })

  it('is just the note for a lone note, and empty for an unknown id', () => {
    expect(chainIds(notes, 'a')).toEqual(['a'])
    expect(chainIds(notes, 'e')).toEqual(['e'])
    expect(chainIds(notes, 'zzz')).toEqual([])
  })
})

describe('tieAction', () => {
  const notes = [n('a', 2), n('b', 2), n('c', 2), n('d', 5), r('e'), n('f', 5)]

  it('ties a run of one pitch, and needs two or more notes', () => {
    expect(tieAction(notes, ['a', 'b'])).toBe('tie')
    expect(tieAction(notes, ['a', 'b', 'c'])).toBe('tie')
    expect(tieAction(notes, ['a'])).toBeNull()
    expect(tieAction(notes, [])).toBeNull()
  })

  it('is nothing when a pair has another pitch or a rest', () => {
    expect(tieAction(notes, ['c', 'd'])).toBeNull()
    expect(tieAction(notes, ['a', 'b', 'c', 'd'])).toBeNull()
    expect(tieAction(notes, ['d', 'e'])).toBeNull()
  })

  it('is untie once every pair is tied, and tie while one is missing', () => {
    const tied = [n('a', 2, 1, true), n('b', 2, 1, true), n('c', 2)]
    expect(tieAction(tied, ['a', 'b', 'c'])).toBe('untie')
    expect(tieAction(tied, ['a', 'b'])).toBe('untie')
    const partly = [n('a', 2, 1, true), n('b', 2), n('c', 2)]
    expect(tieAction(partly, ['a', 'b', 'c'])).toBe('tie')
  })
})
