import { describe, expect, it } from 'vitest'
import { buildPlayback } from '@/music/playback'
import { STOPPED, elapsedBeats, hasFinished, noteIdAt, playheadAt, type TransportState } from '@/music/playhead'
import { maryHadALittleLamb } from '@/music/seed'

const playing = (over: Partial<TransportState> = {}): TransportState => ({
  action: 'play',
  startAt: 20_000,
  bpm: 120, // 500 ms a beat
  loop: false,
  sound: true,
  section: null,
  voice: 'piano',
  countIn: 0,
  ...over,
})
const TOTAL = 8

describe('playheadAt', () => {
  it('is nowhere when stopped', () => {
    expect(playheadAt(STOPPED, TOTAL, 20_100)).toBeNull()
  })

  it('is nowhere until the start time, then runs at the tempo', () => {
    expect(playheadAt(playing(), TOTAL, 19_999)).toBeNull()
    expect(playheadAt(playing(), TOTAL, 20_000)).toEqual({ beat: 0, iteration: 0 })
    expect(playheadAt(playing(), TOTAL, 21_250)).toEqual({ beat: 2.5, iteration: 0 })
  })

  it('ends when the music does', () => {
    expect(playheadAt(playing(), TOTAL, 23_999)?.beat).toBeCloseTo(7.998)
    expect(playheadAt(playing(), TOTAL, 24_000)).toBeNull()
  })

  it('goes round again when looping', () => {
    const loop = playing({ loop: true })
    expect(playheadAt(loop, TOTAL, 24_000)).toEqual({ beat: 0, iteration: 1 })
    expect(playheadAt(loop, TOTAL, 25_500)).toEqual({ beat: 3, iteration: 1 })
    expect(playheadAt(loop, TOTAL, 20_000 + 9 * 4000 + 500)).toEqual({ beat: 1, iteration: 9 })
  })

  it('lets a late joiner land in the middle', () => {
    expect(playheadAt(playing(), TOTAL, 22_500)).toEqual({ beat: 5, iteration: 0 })
  })

  it('has nothing to show for an empty score', () => {
    expect(playheadAt(playing(), 0, 21_000)).toBeNull()
  })

  it('follows a different tempo', () => {
    expect(elapsedBeats(playing({ bpm: 60 }), 22_000)).toBe(2)
  })
})

describe('hasFinished', () => {
  it('is true once a single run has passed its end', () => {
    expect(hasFinished(playing(), TOTAL, 23_999)).toBe(false)
    expect(hasFinished(playing(), TOTAL, 24_000)).toBe(true)
  })

  it('is never true while looping, or when stopped', () => {
    expect(hasFinished(playing({ loop: true }), TOTAL, 99_000)).toBe(false)
    expect(hasFinished(STOPPED, TOTAL, 99_000)).toBe(false)
  })
})

describe('noteIdAt', () => {
  const plan = buildPlayback(maryHadALittleLamb.notes)
  const ids = maryHadALittleLamb.notes.map((n) => n.id)

  it('finds the note sounding at a beat', () => {
    expect(noteIdAt(plan, 0)).toBe(ids[0])
    expect(noteIdAt(plan, 0.99)).toBe(ids[0])
    expect(noteIdAt(plan, 1)).toBe(ids[1])
    expect(noteIdAt(plan, 6.5)).toBe(ids[6]) // inside the half note that fills the end of bar 2 (beats 6–8)
  })

  it('finds the rest too, so it can be highlighted', () => {
    expect(noteIdAt(plan, 23.5)).toBe(ids[20])
  })

  it('finds nothing past the end', () => {
    expect(noteIdAt(plan, plan.totalBeats)).toBeNull()
    expect(noteIdAt(plan, 999)).toBeNull()
  })
})

describe('a section', () => {
  // the music is 3 beats long (a section of the score), 500 ms a beat
  const SECTION_BEATS = 3
  const section = playing({ section: { from: 2, to: 5 }, loop: true })

  it('runs for the length of the section, then goes round again', () => {
    expect(playheadAt(section, SECTION_BEATS, 21_000)).toEqual({ beat: 2, iteration: 0 })
    expect(playheadAt(section, SECTION_BEATS, 21_500)).toEqual({ beat: 0, iteration: 1 })
    expect(playheadAt(section, SECTION_BEATS, 20_000 + 7 * 1500 + 250)).toEqual({ beat: 0.5, iteration: 7 })
  })

  it('without loop, finishes when the section does, not the whole score', () => {
    const once = playing({ section: { from: 2, to: 5 } })
    expect(hasFinished(once, SECTION_BEATS, 21_499)).toBe(false)
    expect(hasFinished(once, SECTION_BEATS, 21_500)).toBe(true)
    expect(playheadAt(once, SECTION_BEATS, 21_500)).toBeNull()
  })

  it('finds the note at a beat of the section', () => {
    const notes = Array.from({ length: 8 }, (_, i) => ({ id: `n${i}`, rest: false, step: 0, dur: 1 as const }))
    const plan = buildPlayback(notes, { from: 2, to: 5 })
    expect(noteIdAt(plan, 0)).toBe('n2')
    expect(noteIdAt(plan, 2.5)).toBe('n4')
    expect(noteIdAt(plan, 3)).toBeNull()
  })
})

describe('STOPPED', () => {
  it('has no section and plays the piano', () => {
    expect(STOPPED.section).toBeNull()
    expect(STOPPED.voice).toBe('piano')
  })
})
