import { describe, expect, it } from 'vitest'
import { canSlurTo, slurAction, tidySlurs, unslurred } from '@/music/slurs'
import type { Duration, Note } from '@/music/types'

const n = (id: string, step: number, dur: Duration = 1, slurred = false): Note => ({ id, rest: false, step, dur, ...(slurred ? { slurred: true as const } : {}) })
const r = (id: string, dur: Duration = 1): Note => ({ id, rest: true, step: 4, dur })

describe('canSlurTo', () => {
  it('needs two real notes, of any pitch', () => {
    expect(canSlurTo(n('a', 2), n('b', 2))).toBe(true)
    expect(canSlurTo(n('a', 2), n('b', 9))).toBe(true)
    expect(canSlurTo(n('a', 2), r('b'))).toBe(false)
    expect(canSlurTo(r('a'), n('b', 4))).toBe(false)
    expect(canSlurTo(n('a', 2), undefined)).toBe(false)
  })
})

describe('tidySlurs', () => {
  it('keeps a good slur and returns the very same array when nothing changes', () => {
    const notes = [n('a', 2, 1, true), n('b', 5), n('c', 7)]
    expect(tidySlurs(notes)).toBe(notes)
  })

  it('drops a slur to nothing, to a rest, and from a rest', () => {
    const notes = [n('a', 2, 1, true), r('b'), { ...r('c'), slurred: true as const }, n('d', 1, 1, true)]
    const tidy = tidySlurs(notes)
    expect(tidy.map((x) => x.slurred)).toEqual([undefined, undefined, undefined, undefined])
    expect(tidy.map((x) => x.id)).toEqual(['a', 'b', 'c', 'd'])
  })

  it('does not change the notes it is given', () => {
    const notes = [n('a', 2, 1, true), r('b')]
    tidySlurs(notes)
    expect(notes[0].slurred).toBe(true)
  })
})

describe('unslurred', () => {
  it('drops the key, and leaves an unslurred note as it is', () => {
    expect('slurred' in unslurred(n('a', 2, 1, true))).toBe(false)
    const plain = n('a', 2)
    expect(unslurred(plain)).toBe(plain)
  })
})

describe('slurAction', () => {
  const notes = [n('a', 0), n('b', 3), n('c', 6), r('d'), n('e', 2)]

  it('slurs a run of notes of any pitches, and needs two or more', () => {
    expect(slurAction(notes, ['a', 'b'])).toBe('slur')
    expect(slurAction(notes, ['a', 'b', 'c'])).toBe('slur')
    expect(slurAction(notes, ['a'])).toBeNull()
    expect(slurAction(notes, [])).toBeNull()
  })

  it('is nothing when a rest is among them', () => {
    expect(slurAction(notes, ['c', 'd'])).toBeNull()
    expect(slurAction(notes, ['c', 'd', 'e'])).toBeNull()
  })

  it('is unslur once every pair is slurred, and slur while one is missing', () => {
    const slurred = [n('a', 0, 1, true), n('b', 3, 1, true), n('c', 6)]
    expect(slurAction(slurred, ['a', 'b', 'c'])).toBe('unslur')
    expect(slurAction(slurred, ['a', 'b'])).toBe('unslur')
    const partly = [n('a', 0, 1, true), n('b', 3), n('c', 6)]
    expect(slurAction(partly, ['a', 'b', 'c'])).toBe('slur')
  })
})
