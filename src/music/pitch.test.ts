import { describe, expect, it } from 'vitest'
import { MAX_STEP, MIN_STEP } from '@/music/types'
import { isStemUp, stepForLetter, stepFromName, stepToPitch, type Letter } from '@/music/pitch'

describe('stepToPitch', () => {
  it('maps the landmark steps from CLAUDE.md', () => {
    expect(stepToPitch(0).name).toBe('E4') // bottom treble line
    expect(stepToPitch(-2).name).toBe('C4') // middle C
    expect(stepToPitch(2).name).toBe('G4')
    expect(stepToPitch(8).name).toBe('F5') // top treble line
  })

  it('covers the whole range A3 to C6', () => {
    expect(stepToPitch(MIN_STEP).name).toBe('A3')
    expect(stepToPitch(MAX_STEP).name).toBe('C6')
  })

  it('walks the letters in order across an octave boundary', () => {
    const names = [-4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7].map((s) => stepToPitch(s).name)
    expect(names).toEqual(['A3', 'B3', 'C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5', 'D5', 'E5'])
  })

  it('produces VexFlow keys', () => {
    expect(stepToPitch(2).vexKey).toBe('g/4')
    expect(stepToPitch(-4).vexKey).toBe('a/3')
    expect(stepToPitch(12).vexKey).toBe('c/6')
  })

  it('produces MIDI numbers', () => {
    expect(stepToPitch(-2).midi).toBe(60) // C4
    expect(stepToPitch(3).midi).toBe(69) // A4
  })

  it('produces frequencies', () => {
    expect(stepToPitch(3).frequency).toBeCloseTo(440, 5) // A4
    expect(stepToPitch(-2).frequency).toBeCloseTo(261.6256, 3) // C4
    expect(stepToPitch(10).frequency).toBeCloseTo(880, 5) // A5 is one octave above A4
  })
})

describe('isStemUp', () => {
  it('points stems up below the middle line (B4 = step 4) and down from it', () => {
    expect(isStemUp(-4)).toBe(true)
    expect(isStemUp(3)).toBe(true) // A4
    expect(isStemUp(4)).toBe(false) // B4, middle line
    expect(isStemUp(12)).toBe(false)
  })
})

describe('stepForLetter', () => {
  it('picks the occurrence of the letter nearest to where you are', () => {
    expect(stepForLetter('G', 1)).toBe(2) // from F4: G4
    expect(stepForLetter('D', 1)).toBe(-1) // from F4: D4 (2 steps down) beats D5 (5 up)
    expect(stepForLetter('E', 0)).toBe(0) // the same note stays put
  })

  it('crosses the octave boundary the short way', () => {
    expect(stepForLetter('C', 4)).toBe(5) // from B4 up to C5
    expect(stepForLetter('B', 5)).toBe(4) // from C5 down to B4
  })

  it('never lands more than 3 steps away when the range allows it', () => {
    const letters: Letter[] = ['C', 'D', 'E', 'F', 'G', 'A', 'B']
    for (const letter of letters) {
      for (let near = 0; near <= 8; near++) {
        expect(Math.abs(stepForLetter(letter, near) - near)).toBeLessThanOrEqual(3)
      }
    }
  })

  it('returns a step whose letter is the one asked for', () => {
    const letters: Letter[] = ['C', 'D', 'E', 'F', 'G', 'A', 'B']
    for (const letter of letters) {
      for (let near = -4; near <= 12; near++) {
        expect(stepToPitch(stepForLetter(letter, near)).letter).toBe(letter)
      }
    }
  })

  it('stays inside A3–C6', () => {
    expect(stepForLetter('D', 12)).toBe(6) // D6 is out of range, so D5
    expect(stepForLetter('G', -4)).toBe(2) // G3 is out of range, so G4
    for (const letter of ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as Letter[]) {
      for (let near = -4; near <= 12; near++) {
        const step = stepForLetter(letter, near)
        expect(step).toBeGreaterThanOrEqual(-4)
        expect(step).toBeLessThanOrEqual(12)
      }
    }
  })
})

describe('stepFromName', () => {
  it('maps the landmark names from CLAUDE.md', () => {
    expect(stepFromName('E4')).toBe(0)
    expect(stepFromName('C4')).toBe(-2)
    expect(stepFromName('G4')).toBe(2)
    expect(stepFromName('F5')).toBe(8)
  })

  it('is the inverse of stepToPitch across the whole range', () => {
    for (let step = MIN_STEP; step <= MAX_STEP; step++) expect(stepFromName(stepToPitch(step).name)).toBe(step)
  })

  it('refuses what is not a natural note in A3–C6', () => {
    for (const bad of ['', 'H4', 'g4', 'G', '4', 'G44', 'G#4', 'Bb4', 'G3', 'A2', 'D6']) expect(stepFromName(bad)).toBeNull()
  })
})
