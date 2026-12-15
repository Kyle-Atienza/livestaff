import { describe, expect, it } from 'vitest'
import { DEFAULT_STUDENT_NAME, resolveStudentName } from '@/realtime/studentName'

describe('resolveStudentName', () => {
  it('prefers the name in the link, then the remembered one', () => {
    expect(resolveStudentName('Mia', 'Leo')).toBe('Mia')
    expect(resolveStudentName(null, 'Leo')).toBe('Leo')
  })

  it('falls back to "Student" when nothing usable is there', () => {
    expect(resolveStudentName(null, null)).toBe(DEFAULT_STUDENT_NAME)
    expect(resolveStudentName('   ', '')).toBe(DEFAULT_STUDENT_NAME)
  })

  it('skips a blank link name but still uses the remembered one', () => {
    expect(resolveStudentName('  ', 'Leo')).toBe('Leo')
  })

  it('tidies what it returns', () => {
    expect(resolveStudentName('  Mia   Rose ', null)).toBe('Mia Rose')
    expect(resolveStudentName('x'.repeat(60), null)).toHaveLength(20)
  })
})
