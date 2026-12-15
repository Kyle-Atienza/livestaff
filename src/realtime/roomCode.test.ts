import { describe, expect, it } from 'vitest'
import { isRoomCode, loadOrCreateRoomCode, newRoomCode, tabStorage } from '@/realtime/roomCode'

describe('newRoomCode', () => {
  it('is always four digits with no leading zero', () => {
    for (let i = 0; i < 2000; i++) expect(newRoomCode()).toMatch(/^[1-9]\d{3}$/)
  })

  it('covers the whole range 1000–9999', () => {
    expect(newRoomCode(() => 0)).toBe('1000')
    expect(newRoomCode(() => 8999)).toBe('9999')
    expect(newRoomCode(() => 9000)).toBe('1000') // wraps around rather than overflowing to five digits
    expect(newRoomCode(() => 0xffffffff)).toMatch(/^[1-9]\d{3}$/)
  })
})

describe('isRoomCode', () => {
  it('accepts exactly four digits', () => {
    expect(isRoomCode('4821')).toBe(true)
    expect(isRoomCode('0042')).toBe(true) // typed codes are not restricted, only generated ones
  })

  it.each(['', '123', '12345', 'abcd', '12 3', '12.3', ' 1234', '1234 ', undefined])('rejects %j', (value) => {
    expect(isRoomCode(value)).toBe(false)
  })
})

describe('loadOrCreateRoomCode', () => {
  const fakeStorage = (initial: Record<string, string> = {}) => {
    const data = { ...initial }
    return {
      data,
      getItem: (key: string) => data[key] ?? null,
      setItem: (key: string, value: string) => {
        data[key] = value
      },
    }
  }

  it('creates a code and remembers it', () => {
    const storage = fakeStorage()
    const code = loadOrCreateRoomCode(storage, () => 1234)
    expect(code).toBe('2234')
    expect(Object.values(storage.data)).toEqual(['2234'])
  })

  it('gives the same code back on a reload', () => {
    const storage = fakeStorage()
    const first = loadOrCreateRoomCode(storage)
    expect(loadOrCreateRoomCode(storage)).toBe(first)
  })

  it('replaces a saved value that is not a room code', () => {
    const storage = fakeStorage({ 'livestaff.roomCode': 'oops' })
    expect(loadOrCreateRoomCode(storage, () => 0)).toBe('1000')
  })

  it('still works when storage is missing or blocked', () => {
    expect(loadOrCreateRoomCode(undefined, () => 5)).toBe('1005')
    const blocked = {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('denied')
      },
    }
    expect(loadOrCreateRoomCode(blocked, () => 5)).toBe('1005')
  })
})

describe('tabStorage', () => {
  it('is undefined where there is no sessionStorage (here: Node), instead of throwing', () => {
    expect(tabStorage()).toBeUndefined()
  })
})
