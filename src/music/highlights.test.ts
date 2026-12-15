import { describe, expect, it } from 'vitest'
import { eraseHighlight, highlightAction, highlightsSurvive, isHighlightColor, paintHighlight, type Highlight } from '@/music/highlights'
import type { Duration, Note } from '@/music/types'

const n = (id: string, dur: Duration = 1): Note => ({ id, rest: false, step: 0, dur })
/** a b c d | e f g h */
const eight = (): Note[] => 'abcdefgh'.split('').map((id) => n(id))
const band = (from: number, to: number, color: Highlight['color'] = 'yellow'): Highlight => ({ from, to, color })

describe('paintHighlight', () => {
  it('adds a band', () => {
    expect(paintHighlight([], { from: 2, to: 5 }, 'green')).toEqual([band(2, 5, 'green')])
  })

  it('keeps the bands in order of where they start', () => {
    const list = paintHighlight([band(4, 6)], { from: 0, to: 2 }, 'pink')
    expect(list).toEqual([band(0, 2, 'pink'), band(4, 6)])
  })

  it('paints over another colour, leaving what sticks out of the new band as it was', () => {
    const list = paintHighlight([band(0, 8, 'yellow')], { from: 2, to: 5 }, 'green')
    expect(list).toEqual([band(0, 2, 'yellow'), band(2, 5, 'green'), band(5, 8, 'yellow')])
  })

  it('joins touching and overlapping bands of the same colour', () => {
    expect(paintHighlight([band(0, 2)], { from: 2, to: 4 }, 'yellow')).toEqual([band(0, 4)])
    expect(paintHighlight([band(0, 3), band(5, 8)], { from: 2, to: 6 }, 'yellow')).toEqual([band(0, 8)])
  })

  it('does not join bands of different colours', () => {
    expect(paintHighlight([band(0, 2, 'yellow')], { from: 2, to: 4 }, 'green')).toEqual([band(0, 2, 'yellow'), band(2, 4, 'green')])
  })

  it('does not change the list it is given', () => {
    const before = [band(0, 8)]
    paintHighlight(before, { from: 2, to: 4 }, 'pink')
    expect(before).toEqual([band(0, 8)])
  })
})

describe('eraseHighlight', () => {
  it('takes away a band that is inside the range', () => {
    expect(eraseHighlight([band(2, 4)], { from: 0, to: 8 })).toEqual([])
  })

  it('cuts a band in two when the range is in the middle of it', () => {
    expect(eraseHighlight([band(0, 8)], { from: 3, to: 5 })).toEqual([band(0, 3), band(5, 8)])
  })

  it('cuts only the part that overlaps at either end', () => {
    expect(eraseHighlight([band(0, 4)], { from: 2, to: 6 })).toEqual([band(0, 2)])
    expect(eraseHighlight([band(4, 8)], { from: 2, to: 6 })).toEqual([band(6, 8)])
  })

  it('leaves bands that only touch the range alone', () => {
    const list = [band(0, 2), band(4, 6)]
    expect(eraseHighlight(list, { from: 2, to: 4 })).toEqual(list)
  })
})

describe('highlightAction', () => {
  it('paints when there is no highlight, or another colour, or it covers only some of the range', () => {
    expect(highlightAction([], { from: 2, to: 4 }, 'yellow')).toBe('paint')
    expect(highlightAction([band(0, 8, 'green')], { from: 2, to: 4 }, 'yellow')).toBe('paint')
    expect(highlightAction([band(2, 3)], { from: 2, to: 4 }, 'yellow')).toBe('paint')
  })

  it('clears when all of the range already has that colour', () => {
    expect(highlightAction([band(0, 8)], { from: 2, to: 4 }, 'yellow')).toBe('clear')
    expect(highlightAction([band(2, 4)], { from: 2, to: 4 }, 'yellow')).toBe('clear')
  })

  it('sees two touching bands of one colour as one', () => {
    expect(highlightAction([band(0, 3), band(3, 6)], { from: 2, to: 5 }, 'yellow')).toBe('clear')
  })
})

describe('highlightsSurvive', () => {
  it('keeps the very same list when an edit leaves every band alone (a pitch change, notes added after)', () => {
    const list = [band(2, 4)]
    const pitched = eight().map((note) => (note.id === 'c' ? { ...note, step: 4 } : note))
    expect(highlightsSurvive(eight(), pitched, list)).toBe(list)
    expect(highlightsSurvive(eight(), [...eight(), n('x')], list)).toBe(list)
  })

  it('drops the bands whose notes moved, and keeps the others', () => {
    const list = [band(0, 2, 'yellow'), band(4, 6, 'green')]
    const longer = eight().map((note) => (note.id === 'd' ? { ...note, dur: 2 as Duration } : note))
    expect(highlightsSurvive(eight(), longer, list)).toEqual([band(0, 2, 'yellow')])
  })

  it('drops them all when a note is put in at the very start', () => {
    expect(highlightsSurvive(eight(), [n('x'), ...eight()], [band(0, 2), band(4, 6)])).toEqual([])
  })
})

describe('isHighlightColor', () => {
  it('knows the colours and nothing else', () => {
    expect(isHighlightColor('yellow')).toBe(true)
    expect(isHighlightColor('orange')).toBe(false)
    expect(isHighlightColor(3)).toBe(false)
    expect(isHighlightColor(undefined)).toBe(false)
  })
})
