import { describe, expect, it } from 'vitest'
import { totalBeats } from '@/music/layout'
import { stepToPitch } from '@/music/pitch'
import { STARTER_SONGS, STARTER_TUNES, barsOfTune, notesOfTune } from '@/music/starters'
import { MAX_BPM, MIN_BPM } from '@/music/types'
import { MAX_TITLE_LENGTH, parseScore } from '@/music/validate'

const names = (id: string, count?: number) =>
  STARTER_SONGS.find((song) => song.id === id)!.score.notes.slice(0, count).map((n) => (n.rest ? 'R' : stepToPitch(n.step).name))

describe('the starter songs', () => {
  it('are ten, each with its own id and title', () => {
    expect(STARTER_SONGS).toHaveLength(10)
    expect(new Set(STARTER_SONGS.map((s) => s.id)).size).toBe(10)
    expect(new Set(STARTER_SONGS.map((s) => s.score.title)).size).toBe(10)
  })

  it('are valid scores, exactly as a student would accept them', () => {
    for (const { id, score } of STARTER_SONGS) {
      expect(parseScore(score), id).toEqual(score)
      expect(score.title.length).toBeLessThanOrEqual(MAX_TITLE_LENGTH)
      expect(score.bpm).toBeGreaterThanOrEqual(MIN_BPM)
      expect(score.bpm).toBeLessThanOrEqual(MAX_BPM)
    }
  })

  it('are short: 4 to 12 bars, filling the last bar', () => {
    for (const { id, score } of STARTER_SONGS) {
      const beats = totalBeats(score.notes)
      expect(beats % 4, `${id} ends mid-bar`).toBe(0)
      expect(beats / 4, id).toBeGreaterThanOrEqual(4)
      expect(beats / 4, id).toBeLessThanOrEqual(12)
    }
  })

  it('never share a note id, so opening one over another is never mistaken for an edit', () => {
    const ids = STARTER_SONGS.flatMap((song) => song.score.notes.map((n) => n.id))
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('all end on middle C, the tune coming home', () => {
    for (const { id, score } of STARTER_SONGS) {
      const last = score.notes.at(-1)!
      expect(last.rest, id).toBe(false)
      expect(stepToPitch(last.step).name, id).toBe('C4')
    }
  })

  it('keep to the natural notes of C major, from C4 to A4', () => {
    const allowed = new Set(['C4', 'D4', 'E4', 'F4', 'G4', 'A4'])
    for (const { id, score } of STARTER_SONGS) {
      for (const note of score.notes) expect(allowed.has(stepToPitch(note.step).name), `${id}: ${stepToPitch(note.step).name}`).toBe(true)
    }
  })

  it('include Mary Had a Little Lamb, the app\'s own seed', () => {
    expect(STARTER_SONGS.some((s) => s.score.title === 'Mary Had a Little Lamb')).toBe(true)
  })
})

describe('the tunes', () => {
  it('write every bar as 4 beats', () => {
    for (const { slug, tune } of STARTER_TUNES) {
      barsOfTune(tune).forEach((bar, i) => {
        const beats = bar.reduce((sum, word) => sum + Number(word.split(':')[1]), 0)
        expect(beats, `${slug}, bar ${i + 1}`).toBe(4)
      })
    }
  })

  it('are the tunes they are named after (first phrase of each)', () => {
    expect(names('starter-twinkle', 14)).toEqual('C C G G A A G F F E E D D C'.split(' ').map((n) => `${n}4`))
    expect(names('starter-hot-cross-buns', 3)).toEqual(['E4', 'D4', 'C4'])
    expect(names('starter-old-macdonald', 11)).toEqual('C C C G A A G E E D D'.split(' ').map((n) => `${n}4`))
    expect(names('starter-baa-baa', 9)).toEqual('C C G G A A A A G'.split(' ').map((n) => `${n}4`))
    expect(names('starter-london-bridge', 7)).toEqual('G A G F E F G'.split(' ').map((n) => `${n}4`))
    expect(names('starter-au-clair', 7)).toEqual('C C C D E D C'.split(' ').map((n) => `${n}4`))
    expect(names('starter-lightly-row', 13)).toEqual('G E E F D D C D E F G G G'.split(' ').map((n) => `${n}4`))
    expect(names('starter-itsy-bitsy', 6)).toEqual('C C C D E E'.split(' ').map((n) => `${n}4`))
    expect(names('starter-rain-rain', 5)).toEqual('G E G G E'.split(' ').map((n) => `${n}4`))
  })

  it('Twinkle has the long shape: A B C C A B, two bars each', () => {
    expect(barsOfTune(STARTER_TUNES[0].tune)).toHaveLength(12)
  })

  it('read notes, rests and lengths from the text', () => {
    expect(notesOfTune('x', 'E4:1 R:2 C5:0.5')).toEqual([
      { id: 'x-1', rest: false, step: 0, dur: 1 },
      { id: 'x-2', rest: true, step: 0, dur: 2 },
      { id: 'x-3', rest: false, step: 5, dur: 0.5 },
    ])
  })

  it('can write dotted notes: a dotted quarter then an eighth', () => {
    const notes = notesOfTune('x', 'G4:1.5 A4:0.5 B4:2 | C5:3 R:1')
    expect(notes.map((x) => x.dur)).toEqual([1.5, 0.5, 2, 3, 1])
  })

  it('refuse a typo rather than carry on with a wrong note', () => {
    expect(() => notesOfTune('x', 'H4:1')).toThrow()
    expect(() => notesOfTune('x', 'C4:2.5')).toThrow()
    expect(() => notesOfTune('x', 'C4:0.75')).toThrow() // a dotted eighth does not exist
    expect(() => notesOfTune('x', 'C4')).toThrow()
    expect(() => notesOfTune('x', 'C2:1')).toThrow() // below the range
  })
})
