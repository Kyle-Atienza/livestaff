import { describe, expect, it } from 'vitest'
import { changedNoteId, countChanges } from '@/music/changes'
import type { Note } from '@/music/types'

const n = (id: string, step = 0, dur: Note['dur'] = 1): Note => ({ id, rest: false, step, dur })
const r = (id: string, dur: Note['dur'] = 1, step = 4): Note => ({ id, rest: true, step, dur })
const base = () => [n('a'), n('b', 1), n('c', 2), n('d', 3)]

describe('countChanges', () => {
  it('is 0 for the same notes, however they were reached', () => {
    expect(countChanges(base(), base())).toBe(0)
    expect(countChanges([], [])).toBe(0)
  })

  it('counts a moved note once', () => {
    const after = base()
    after[1] = n('b', 5)
    expect(countChanges(base(), after)).toBe(1)
  })

  it('counts a note turned into a rest, and a length change', () => {
    const after = [n('a'), { ...n('b', 1), rest: true }, n('c', 2, 2), n('d', 3)]
    expect(countChanges(base(), after)).toBe(2)
  })

  it('counts a tie that was added or taken away', () => {
    const tied = [n('a'), { ...n('b'), tied: true as const }, n('c', 2), n('d', 3)]
    expect(countChanges(base(), tied)).toBe(1)
    expect(countChanges(tied, base())).toBe(1)
    expect(changedNoteId(base(), tied)).toBe('b')
  })

  it('counts a slur that was added or taken away', () => {
    const slurred = [n('a'), { ...n('b'), slurred: true as const }, n('c', 2), n('d', 3)]
    expect(countChanges(base(), slurred)).toBe(1)
    expect(countChanges(slurred, base())).toBe(1)
    expect(changedNoteId(base(), slurred)).toBe('b')
  })

  it('counts added and removed notes', () => {
    expect(countChanges(base(), [...base(), n('e')])).toBe(1)
    expect(countChanges(base(), base().slice(0, 2))).toBe(2)
    expect(countChanges(base(), [])).toBe(4)
    expect(countChanges([], base())).toBe(4)
  })

  it('counts an overwrite as the new note plus the notes it swallowed', () => {
    const after = [n('a'), n('new', 7, 2), n('d', 3)] // a half note written over b and c
    expect(countChanges(base(), after)).toBe(3)
  })

  it('ignores the pitch hidden under a rest', () => {
    expect(countChanges([r('x', 1, 4)], [r('x', 1, 9)])).toBe(0)
  })

  it('goes back to 0 when an edit is undone', () => {
    const edited = [n('a', 5), ...base().slice(1)]
    expect(countChanges(base(), edited)).toBe(1)
    expect(countChanges(base(), base())).toBe(0)
  })
})

describe('changedNoteId', () => {
  it('points at the one note that changed', () => {
    const after = base()
    after[2] = n('c', 6)
    expect(changedNoteId(base(), after)).toBe('c')
  })

  it('points at the first of several, in score order', () => {
    const after = [n('a'), n('b', 9), n('c', 9), n('d', 3)]
    expect(changedNoteId(base(), after)).toBe('b')
  })

  it('points at a note that was added', () => {
    expect(changedNoteId(base(), [...base(), n('e')])).toBe('e')
  })

  it('has nothing to point at when notes were only removed, or nothing changed', () => {
    expect(changedNoteId(base(), base().slice(0, 3))).toBeUndefined()
    expect(changedNoteId(base(), base())).toBeUndefined()
  })
})

describe('changedNoteId when a different song is opened', () => {
  it('points at nothing when the two versions share no notes at all', () => {
    expect(changedNoteId(base(), [n('x'), n('y')])).toBeUndefined()
  })

  it('still points at the new note when the first note is written into an empty score', () => {
    expect(changedNoteId([], [n('x')])).toBe('x')
  })

  it('still points at a changed note when others are kept', () => {
    expect(changedNoteId(base(), [n('a'), n('new')])).toBe('new')
  })
})

describe('labels count as changes', () => {
  it('a written, changed or removed label is one changed note', () => {
    const labelled = (label?: string) => base().map((note, i) => (i === 1 && label !== undefined ? { ...note, label } : note))
    expect(countChanges(base(), labelled('1'))).toBe(1)
    expect(countChanges(labelled('1'), labelled('2'))).toBe(1)
    expect(countChanges(labelled('1'), base())).toBe(1)
    expect(countChanges(labelled('1'), labelled('1'))).toBe(0)
  })

  it('points the students at the note that was labelled', () => {
    const after = base().map((note, i) => (i === 2 ? { ...note, label: 'mf' } : note))
    expect(changedNoteId(base(), after)).toBe('c')
  })
})
