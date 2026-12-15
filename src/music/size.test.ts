import { describe, expect, it } from 'vitest'
import { studentScale } from '@/music/geometry'
import { DEFAULT_SIZE, SIZE_STEPS, canStep, effectiveScale, parseSize, stepSize } from '@/music/size'

describe('stepSize', () => {
  it('moves one step up and down through the list', () => {
    expect(stepSize(1, 1)).toBe(1.25)
    expect(stepSize(1, -1)).toBe(0.8)
    expect(stepSize(1.25, 1)).toBe(1.5)
  })

  it('stays at either end', () => {
    expect(stepSize(SIZE_STEPS[SIZE_STEPS.length - 1], 1)).toBe(2)
    expect(stepSize(SIZE_STEPS[0], -1)).toBe(0.6)
  })

  it('snaps a value that is not a step to the nearest one first', () => {
    expect(stepSize(1.1, 1)).toBe(1.25) // 1.1 is nearest to 1, so one up is 1.25
    expect(stepSize(7, -1)).toBe(1.75)
  })

  it('walks the whole list and back', () => {
    let size: number = SIZE_STEPS[0]
    const up: number[] = [size]
    for (let i = 0; i < SIZE_STEPS.length - 1; i++) up.push((size = stepSize(size, 1)))
    expect(up).toEqual([...SIZE_STEPS])
    for (let i = 0; i < SIZE_STEPS.length - 1; i++) size = stepSize(size, -1)
    expect(size).toBe(SIZE_STEPS[0])
  })
})

describe('canStep', () => {
  it('is false only at the ends', () => {
    expect(canStep(1, 1)).toBe(true)
    expect(canStep(1, -1)).toBe(true)
    expect(canStep(2, 1)).toBe(false)
    expect(canStep(0.6, -1)).toBe(false)
    expect(canStep(0.6, 1)).toBe(true)
  })
})

describe('effectiveScale', () => {
  it('is the screen\'s own scale at 100%', () => {
    expect(effectiveScale(1, 400)).toBe(studentScale(400))
    expect(effectiveScale(1, 1000)).toBe(1.5)
  })

  it('multiplies the screen scale by the size', () => {
    expect(effectiveScale(1.25, 560)).toBeCloseTo(1.25)
    expect(effectiveScale(0.8, 1000)).toBeCloseTo(1.2)
  })

  it('never goes below half or above triple the natural size', () => {
    expect(effectiveScale(0.6, 300)).toBe(0.6)
    expect(effectiveScale(2, 1000)).toBe(3)
    expect(effectiveScale(2, 2000)).toBe(3)
  })
})

describe('parseSize', () => {
  it('reads back a saved size', () => {
    expect(parseSize('1.5')).toBe(1.5)
    expect(parseSize('0.6')).toBe(0.6)
  })

  it('falls back to 100% for nothing, nonsense, or a size that is not on offer', () => {
    for (const raw of [null, '', 'big', '7', '-1', 'NaN', '1.3']) expect(parseSize(raw)).toBe(DEFAULT_SIZE)
  })
})
