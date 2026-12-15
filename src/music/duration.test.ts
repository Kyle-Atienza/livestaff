import { describe, expect, it } from 'vitest'
import { BASE_DURATIONS, DURATIONS, baseOf, canDot, dotted, isDotted, isDuration, withDot } from '@/music/duration'
import { DURATION_NAMES } from '@/music/types'

describe('lengths', () => {
  it('are the four plain ones plus dotted quarter and dotted half', () => {
    expect(DURATIONS).toEqual([0.5, 1, 1.5, 2, 3, 4])
    expect(BASE_DURATIONS).toEqual([0.5, 1, 2, 4])
  })

  it('every length has a name', () => {
    for (const dur of DURATIONS) expect(DURATION_NAMES[dur]).toBeTruthy()
    expect(DURATION_NAMES[1.5]).toBe('dotted quarter')
    expect(DURATION_NAMES[3]).toBe('dotted half')
  })

  it('isDuration accepts only those', () => {
    for (const dur of DURATIONS) expect(isDuration(dur)).toBe(true)
    for (const bad of [0, 0.25, 0.75, 2.5, 3.5, 5, 6, -1, NaN]) expect(isDuration(bad)).toBe(false)
  })
})

describe('dots', () => {
  it('isDotted and baseOf', () => {
    expect(DURATIONS.filter(isDotted)).toEqual([1.5, 3])
    expect(DURATIONS.map(baseOf)).toEqual([0.5, 1, 1, 2, 2, 4])
  })

  it('only quarter and half can take a dot: a dotted eighth needs sixteenths, a dotted whole is longer than the bar', () => {
    expect(DURATIONS.filter(canDot)).toEqual([1, 1.5, 2, 3])
    expect(dotted(1)).toBe(1.5)
    expect(dotted(2)).toBe(3)
    expect(dotted(0.5)).toBeNull()
    expect(dotted(4)).toBeNull()
    expect(dotted(1.5)).toBe(1.5)
  })

  it('withDot switches the dot on and off', () => {
    expect(withDot(1, true)).toBe(1.5)
    expect(withDot(1.5, false)).toBe(1)
    expect(withDot(3, false)).toBe(2)
    expect(withDot(2, false)).toBe(2)
    expect(withDot(4, true)).toBeNull()
    expect(withDot(0.5, true)).toBeNull()
  })
})
