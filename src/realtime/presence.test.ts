import { describe, expect, it } from 'vitest'
import { cleanName, parseStudents } from '@/realtime/presence'

describe('cleanName', () => {
  it('trims and collapses spaces', () => {
    expect(cleanName('  Mia   Rose ')).toBe('Mia Rose')
  })

  it('cuts a very long name', () => {
    expect(cleanName('x'.repeat(50))).toHaveLength(20)
    expect(cleanName('abcdefghij klmnopqrst uvwxyz')).toBe('abcdefghij klmnopqrs')
  })

  it('leaves nothing for a blank name', () => {
    expect(cleanName('   \n\t ')).toBe('')
  })
})

describe('parseStudents', () => {
  it('lists students from the presence state, by name', () => {
    const state = {
      k2: [{ presence_ref: 'r', name: 'Zoe', device: 'iPad' }],
      k1: [{ presence_ref: 'r', name: 'Ava', device: 'iPhone' }],
    }
    expect(parseStudents(state)).toEqual([
      { id: 'k1', name: 'Ava', device: 'iPhone', preview: false },
      { id: 'k2', name: 'Zoe', device: 'iPad', preview: false },
    ])
  })

  it('counts a key once, using its latest entry', () => {
    const state = { k: [{ name: 'Old', device: 'iPad' }, { name: 'New', device: 'iPad' }] }
    expect(parseStudents(state)).toEqual([{ id: 'k', name: 'New', device: 'iPad', preview: false }])
  })

  it('fills in a missing or blank name and device', () => {
    expect(parseStudents({ k: [{}] })).toEqual([{ id: 'k', name: 'Student', device: 'Device', preview: false }])
    expect(parseStudents({ k: [{ name: '   ', device: 7 }] })).toEqual([{ id: 'k', name: 'Student', device: 'Device', preview: false }])
  })

  it("marks the teacher's own preview tab, and only for a real `true`", () => {
    const state = {
      a: [{ name: 'Preview', device: 'Mac', preview: true }],
      b: [{ name: 'Mia', device: 'iPad', preview: 'yes' }],
    }
    expect(parseStudents(state).map((s) => [s.name, s.preview])).toEqual([
      ['Mia', false],
      ['Preview', true],
    ])
  })

  it('tidies a hostile name and device', () => {
    const [student] = parseStudents({ k: [{ name: '  <b>' + 'a'.repeat(40) + '  ', device: 'd'.repeat(99) }] })
    expect(student.name.length).toBeLessThanOrEqual(20)
    expect(student.device).toHaveLength(30)
  })

  it('skips entries that are not usable', () => {
    expect(parseStudents({ a: [], b: 'nope', c: [null], d: [[]] })).toEqual([])
    expect(parseStudents(null)).toEqual([])
    expect(parseStudents([])).toEqual([])
    expect(parseStudents('x')).toEqual([])
  })
})
