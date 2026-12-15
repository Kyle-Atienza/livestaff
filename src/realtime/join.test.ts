import { describe, expect, it } from 'vitest'
import { checkJoin, sanitizeCodeInput } from '@/realtime/join'

describe('sanitizeCodeInput', () => {
  it('keeps digits only, up to 4', () => {
    expect(sanitizeCodeInput('48 21')).toBe('4821')
    expect(sanitizeCodeInput('12-34-56')).toBe('1234')
    expect(sanitizeCodeInput('abc')).toBe('')
  })
})

describe('checkJoin', () => {
  it('accepts a 4-digit code and a name, tidied', () => {
    expect(checkJoin(' 4821 ', '  Mia   Rose ')).toEqual({ ok: true, code: '4821', name: 'Mia Rose' })
  })

  it('asks for the code first when it is wrong or short', () => {
    expect(checkJoin('48', 'Mia')).toMatchObject({ ok: false, field: 'code' })
    expect(checkJoin('', '')).toMatchObject({ ok: false, field: 'code' })
  })

  it('asks for a name when the code is fine', () => {
    expect(checkJoin('4821', '   ')).toMatchObject({ ok: false, field: 'name' })
  })

  it('cuts a too-long name instead of refusing it', () => {
    const check = checkJoin('4821', 'x'.repeat(60))
    expect(check.ok && check.name).toHaveLength(20)
  })
})
