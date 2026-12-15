import { describe, expect, it } from 'vitest'
import { beatsToSeconds, buildPlayback } from '@/music/playback'
import { maryHadALittleLamb } from '@/music/seed'
import type { Duration, Note } from '@/music/types'

let id = 0
const note = (step: number, dur: Duration): Note => ({ id: `p${id++}`, rest: false, step, dur })
const rest = (dur: Duration): Note => ({ id: `p${id++}`, rest: true, step: 0, dur })

describe('buildPlayback', () => {
  it('is empty for an empty score', () => {
    expect(buildPlayback([])).toEqual({ events: [], totalBeats: 0, offsetBeat: 0 })
  })

  it('starts each note where the previous one ends', () => {
    const { events, totalBeats } = buildPlayback([note(0, 1), note(2, 0.5), note(2, 0.5), note(0, 2)])
    expect(events.map((e) => e.startBeat)).toEqual([0, 1, 1.5, 2])
    expect(events.map((e) => e.durBeats)).toEqual([1, 0.5, 0.5, 2])
    expect(totalBeats).toBe(4)
  })

  it('keeps note ids in order so the highlight can follow along', () => {
    const notes = [note(0, 1), rest(1), note(1, 2)]
    expect(buildPlayback(notes).events.map((e) => e.noteId)).toEqual(notes.map((n) => n.id))
  })

  it('gives notes a frequency from their pitch and rests none', () => {
    const { events } = buildPlayback([note(3, 1), rest(1), note(-2, 1)])
    expect(events[0].frequency).toBeCloseTo(440, 5) // A4
    expect(events[1]).toMatchObject({ rest: true, frequency: null })
    expect(events[2].frequency).toBeCloseTo(261.6256, 3) // C4
  })

  it('does not count the empty bar kept for writing as music', () => {
    // 8 quarters end exactly on a bar line, so layout adds an empty bar. It must not add time.
    const notes = Array.from({ length: 8 }, () => note(0, 1))
    const plan = buildPlayback(notes)
    expect(plan.events).toHaveLength(8)
    expect(plan.totalBeats).toBe(8)
  })

  it('plays the seed score: 32 beats, E D C D first, a silent beat 4 of bar 6, a whole C4 last', () => {
    const { events, totalBeats } = buildPlayback(maryHadALittleLamb.notes)
    expect(totalBeats).toBe(32)
    expect(events).toHaveLength(maryHadALittleLamb.notes.length)
    // E4, D4, C4, D4
    expect(events.slice(0, 4).map((e) => Math.round(e.frequency ?? 0))).toEqual([330, 294, 262, 294])
    const silent = events.filter((e) => e.rest)
    expect(silent).toHaveLength(1)
    expect(silent[0].startBeat).toBe(23) // bar 6 starts at beat 20; the rest is on its beat 4
    expect(events.at(-1)).toMatchObject({ startBeat: 28, durBeats: 4, rest: false })
    expect(Math.round(events.at(-1)?.frequency ?? 0)).toBe(262) // C4
  })
})

describe('beatsToSeconds', () => {
  it('converts at the given tempo', () => {
    expect(beatsToSeconds(1, 60)).toBe(1)
    expect(beatsToSeconds(4, 120)).toBe(2)
    expect(beatsToSeconds(32, 100)).toBeCloseTo(19.2, 10)
  })
})

describe('buildPlayback with a section', () => {
  // quarters a b c d e f g h, steps 0..7
  const eight = Array.from({ length: 8 }, (_, i) => note(i, 1))

  it('plays only the notes inside it, starting again from beat 0', () => {
    const plan = buildPlayback(eight, { from: 2, to: 5 })
    expect(plan.events.map((e) => e.noteId)).toEqual([eight[2].id, eight[3].id, eight[4].id])
    expect(plan.events.map((e) => e.startBeat)).toEqual([0, 1, 2])
    expect(plan.totalBeats).toBe(3)
    expect(plan.offsetBeat).toBe(2) // where on the staff the plan begins
  })

  it('is the whole score when there is no section', () => {
    expect(buildPlayback(eight, null)).toEqual(buildPlayback(eight))
    expect(buildPlayback(eight).offsetBeat).toBe(0)
  })

  it('keeps the rests and the longer notes inside it', () => {
    const notes = [note(0, 1), rest(1), note(2, 2), note(3, 4)]
    const plan = buildPlayback(notes, { from: 1, to: 4 })
    expect(plan.events.map((e) => [e.rest, e.startBeat, e.durBeats])).toEqual([
      [true, 0, 1],
      [false, 1, 2],
    ])
  })

  it('shortens a note that would run past its end', () => {
    const plan = buildPlayback([note(0, 4)], { from: 0, to: 3 })
    expect(plan.events[0].durBeats).toBe(3)
    expect(plan.totalBeats).toBe(3)
  })

  it('stops at the end of the score if the section reaches past it', () => {
    const plan = buildPlayback(eight, { from: 6, to: 40 })
    expect(plan.events).toHaveLength(2)
    expect(plan.totalBeats).toBe(2)
  })

  it('has nothing to play when the section is beyond the music', () => {
    const plan = buildPlayback(eight, { from: 20, to: 24 })
    expect(plan.events).toEqual([])
    expect(plan.totalBeats).toBe(0)
  })
})

describe('tied notes', () => {
  const tied = (step: number, dur: Duration, tieOn = true): Note => ({ ...note(step, dur), ...(tieOn ? { tied: true as const } : {}) })

  it('are one sound: struck once, held through all of them, under the first note', () => {
    const notes = [tied(2, 2), tied(2, 1), note(2, 1), note(5, 4)]
    const plan = buildPlayback(notes)
    expect(plan.events).toHaveLength(2)
    expect(plan.events[0]).toMatchObject({ noteId: notes[0].id, startBeat: 0, durBeats: 4 })
    expect(plan.events[1]).toMatchObject({ noteId: notes[3].id, startBeat: 4, durBeats: 4 })
    expect(plan.totalBeats).toBe(8) // the time is unchanged
  })

  it('a tie over a bar line carries on into the next bar', () => {
    const notes = [note(0, 3), tied(2, 1), note(2, 3), rest(1)]
    const plan = buildPlayback(notes)
    expect(plan.events.map((e) => [e.startBeat, e.durBeats])).toEqual([[0, 3], [3, 4], [7, 1]])
  })

  it('a section that starts in the middle of a tie strikes the first note it holds', () => {
    const notes = [tied(2, 2), tied(2, 1), note(2, 1), note(5, 4)]
    const plan = buildPlayback(notes, { from: 2, to: 8 })
    expect(plan.events[0]).toMatchObject({ noteId: notes[1].id, startBeat: 0, durBeats: 2 })
  })

  it('a section that ends in the middle of a tie cuts the sound at its end', () => {
    const notes = [tied(2, 2), note(2, 2), note(5, 4)]
    const plan = buildPlayback(notes, { from: 0, to: 3 })
    expect(plan.events).toHaveLength(1)
    expect(plan.events[0].durBeats).toBe(3)
  })
})

describe('dotted notes', () => {
  it('last a beat and a half, or three', () => {
    const plan = buildPlayback([note(2, 1.5), note(2, 0.5), note(2, 3), note(2, 1)])
    expect(plan.events.map((e) => [e.startBeat, e.durBeats])).toEqual([[0, 1.5], [1.5, 0.5], [2, 3], [5, 1]])
  })
})

describe('slurred notes', () => {
  const slurred = (step: number, dur: Duration, on = true): Note => ({ ...note(step, dur), ...(on ? { slurred: true as const } : {}) })

  it('are played legato, up to the last note of the slur, which ends normally', () => {
    const plan = buildPlayback([slurred(0, 1), slurred(2, 1), slurred(4, 1, false), note(2, 1)])
    expect(plan.events.map((e) => e.legato)).toEqual([true, true, false, false])
    expect(plan.events).toHaveLength(4) // each note is still its own sound
  })

  it('a slur over a tied pair carries on from the last tied note', () => {
    const notes: Note[] = [{ ...note(2, 2), tied: true }, slurred(2, 2), note(5, 4)]
    const plan = buildPlayback(notes)
    expect(plan.events).toHaveLength(2)
    expect(plan.events[0]).toMatchObject({ durBeats: 4, legato: true })
  })

  it('notes that are not slurred are not legato', () => {
    expect(buildPlayback([note(0, 1), note(2, 1)]).events.map((e) => e.legato)).toEqual([false, false])
  })
})
