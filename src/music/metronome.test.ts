import { describe, expect, it } from 'vitest'
import {
  COUNT_IN_CHOICES,
  DEFAULT_METRONOME,
  beatInfo,
  beatMs,
  clickAt,
  clicksOfIteration,
  countInBeats,
  isCountInBars,
  type MetronomeState,
} from '@/music/metronome'
import { STOPPED, type TransportState } from '@/music/playhead'

const metronome = (over: Partial<MetronomeState> = {}): MetronomeState => ({ ...DEFAULT_METRONOME, ...over })

// 120 bpm = 500 ms a beat, which keeps the sums easy. The music starts at 10_000, after `countIn` beats of count-in.
const playing = (over: Partial<TransportState> = {}): TransportState => ({
  ...STOPPED,
  action: 'play',
  startAt: 10_000,
  bpm: 120,
  ...over,
})

describe('beat grid', () => {
  it('a beat lasts 60000 / bpm ms', () => {
    expect(beatMs(120)).toBe(500)
    expect(beatMs(60)).toBe(1000)
    expect(beatMs(100)).toBe(600)
  })

  it('wraps the position within the bar and accents beat 1', () => {
    const beats = [0, 1, 2, 3, 4, 5, 6].map((i) => beatInfo(3, i, false))
    expect(beats.map((b) => b.inBar)).toEqual([0, 1, 2, 0, 1, 2, 0])
    expect(beats.map((b) => b.accent)).toEqual([true, false, false, true, false, false, true])
  })

  it('knows which clicks are the count-in', () => {
    expect(beatInfo(4, 0, true).countIn).toBe(true)
    expect(beatInfo(4, 0, false).countIn).toBe(false)
  })
})

describe('count-in settings', () => {
  it('offers none, one bar or two bars, and starts with none', () => {
    expect([...COUNT_IN_CHOICES]).toEqual([0, 1, 2])
    expect(DEFAULT_METRONOME.countInBars).toBe(0)
    expect(DEFAULT_METRONOME.on).toBe(false)
  })

  it('only 0, 1 and 2 are valid', () => {
    for (const ok of [0, 1, 2]) expect(isCountInBars(ok)).toBe(true)
    for (const bad of [3, -1, 1.5, '1', null, undefined, true]) expect(isCountInBars(bad)).toBe(false)
  })

  it('counts the beats in the count-in: bars × beats per bar', () => {
    expect(countInBeats(metronome({ countInBars: 0 }))).toBe(0)
    expect(countInBeats(metronome({ countInBars: 1 }))).toBe(4)
    expect(countInBeats(metronome({ countInBars: 2 }))).toBe(8)
    expect(countInBeats(metronome({ countInBars: 2, beatsPerBar: 3 }))).toBe(6)
  })
})

describe('clicksOfIteration', () => {
  it('has no clicks at all with no count-in and the metronome off', () => {
    expect(clicksOfIteration({ countIn: 0 }, metronome(), 8, 0)).toEqual([])
  })

  it('clicks once a beat along with the music when the metronome is on, beat 1 of each bar accented', () => {
    const clicks = clicksOfIteration({ countIn: 0 }, metronome({ on: true }), 8, 0)
    expect(clicks.map((c) => c.beat)).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
    expect(clicks.map((c) => c.accent)).toEqual([true, false, false, false, true, false, false, false])
    expect(clicks.every((c) => !c.countIn)).toBe(true)
  })

  it('puts the count-in before the music, at negative beats, ending exactly one beat before beat 0', () => {
    const clicks = clicksOfIteration({ countIn: 4 }, metronome({ on: true }), 4, 0)
    expect(clicks.map((c) => c.beat)).toEqual([-4, -3, -2, -1, 0, 1, 2, 3])
    expect(clicks.map((c) => c.countIn)).toEqual([true, true, true, true, false, false, false, false])
  })

  it('count-in clicks sound even when the metronome is off, and then nothing follows them', () => {
    const clicks = clicksOfIteration({ countIn: 4 }, metronome({ on: false }), 8, 0)
    expect(clicks.map((c) => c.beat)).toEqual([-4, -3, -2, -1])
    expect(clicks.every((c) => c.countIn)).toBe(true)
  })

  it('accents beat 1 of the count-in and of the music', () => {
    const clicks = clicksOfIteration({ countIn: 8 }, metronome({ on: true }), 4, 0)
    const accented = clicks.filter((c) => c.accent).map((c) => c.beat)
    expect(accented).toEqual([-8, -4, 0])
  })

  it('a 3-beat bar counts in 3 and accents every third beat', () => {
    const clicks = clicksOfIteration({ countIn: 3 }, metronome({ on: true, beatsPerBar: 3 }), 6, 0)
    expect(clicks.filter((c) => c.accent).map((c) => c.beat)).toEqual([-3, 0, 3])
  })

  it('only the first go through has a count-in', () => {
    const second = clicksOfIteration({ countIn: 4 }, metronome({ on: true }), 4, 1)
    expect(second.map((c) => c.beat)).toEqual([0, 1, 2, 3])
    expect(second.every((c) => !c.countIn)).toBe(true)
  })

  it('every go through starts its bars again, so a looped part always returns on beat 1', () => {
    // A 6-beat loop in 4/4: not a whole number of bars, but each go round still opens with an accent.
    for (const iteration of [0, 1, 2, 3]) {
      const clicks = clicksOfIteration({ countIn: 0 }, metronome({ on: true }), 6, iteration)
      expect(clicks[0].accent).toBe(true)
      expect(clicks[0].inBar).toBe(0)
    }
  })

  it('gives every click of one Play its own number, going round the loop included', () => {
    const t = { countIn: 4 }
    const m = metronome({ on: true })
    const all = [0, 1, 2].flatMap((it) => clicksOfIteration(t, m, 4, it))
    const numbers = all.map((c) => c.index)
    expect(new Set(numbers).size).toBe(numbers.length)
    expect(numbers).toEqual(Array.from({ length: 16 }, (_, i) => i)) // 4 count-in, then 4 a go through, three times
  })

  it('a part that ends part way through a beat gets a click for the beat it is in', () => {
    const clicks = clicksOfIteration({ countIn: 0 }, metronome({ on: true }), 2.5, 0)
    expect(clicks.map((c) => c.beat)).toEqual([0, 1, 2])
  })
})

describe('clickAt', () => {
  const on = metronome({ on: true })
  const off = metronome({ on: false })

  it('is null when stopped', () => {
    expect(clickAt({ ...playing(), action: 'stop' }, on, 8, 10_100)).toBeNull()
  })

  it('is null for an empty score', () => {
    expect(clickAt(playing(), on, 0, 10_100)).toBeNull()
  })

  it('numbers the music beats from the start', () => {
    const t = playing()
    expect(clickAt(t, on, 8, 10_000)).toMatchObject({ index: 0, inBar: 0, accent: true, countIn: false })
    expect(clickAt(t, on, 8, 10_499)).toMatchObject({ index: 0 })
    expect(clickAt(t, on, 8, 10_500)).toMatchObject({ index: 1, inBar: 1, accent: false })
    expect(clickAt(t, on, 8, 12_000)).toMatchObject({ index: 4, inBar: 0, accent: true })
  })

  it('is null in the music when the metronome is off', () => {
    expect(clickAt(playing(), off, 8, 10_700)).toBeNull()
  })

  it('is null before the music has run out of the way: the lead-in before the count-in', () => {
    const t = playing({ countIn: 4 }) // count-in clicks at 8000, 8500, 9000, 9500
    expect(clickAt(t, on, 8, 7_999)).toBeNull()
    expect(clickAt(t, on, 8, 8_000)).toMatchObject({ countIn: true, index: 0 })
  })

  it('lights the count-in beats 1 to 4, then the music from beat 1 again', () => {
    const t = playing({ countIn: 4 })
    const at = (ms: number) => clickAt(t, off, 8, ms)
    expect([8_000, 8_500, 9_000, 9_500].map((ms) => at(ms)?.inBar)).toEqual([0, 1, 2, 3])
    expect(at(9_999)).toMatchObject({ countIn: true, inBar: 3 })
    expect(at(10_000)).toBeNull() // the music, with the metronome off: nothing to show
    expect(clickAt(t, on, 8, 10_000)).toMatchObject({ countIn: false, inBar: 0, accent: true })
  })

  it('shows the count-in even with the metronome off', () => {
    const t = playing({ countIn: 8 })
    expect(clickAt(t, off, 8, 6_000)).toMatchObject({ countIn: true, index: 0, accent: true })
    expect(clickAt(t, off, 8, 8_000)).toMatchObject({ countIn: true, index: 4, accent: true })
  })

  it('the music clicks carry on numbering after the count-in, so a screen sees every one as new', () => {
    const t = playing({ countIn: 4 })
    expect(clickAt(t, on, 8, 9_500)?.index).toBe(3)
    expect(clickAt(t, on, 8, 10_000)?.index).toBe(4)
    expect(clickAt(t, on, 8, 10_500)?.index).toBe(5)
  })

  it('stops after the last beat without loop', () => {
    const t = playing()
    expect(clickAt(t, on, 4, 11_999)).toMatchObject({ index: 3 })
    expect(clickAt(t, on, 4, 12_000)).toBeNull()
  })

  it('goes round again with loop, starting the bar count over each time', () => {
    const t = playing({ loop: true })
    // 6 beats a go through = 3000 ms; the second go through starts at 13_000.
    expect(clickAt(t, on, 6, 12_999)).toMatchObject({ index: 5, inBar: 1 })
    expect(clickAt(t, on, 6, 13_000)).toMatchObject({ index: 6, inBar: 0, accent: true })
  })

  it('does not count in again when the loop comes round', () => {
    const t = playing({ loop: true, countIn: 4 })
    expect(clickAt(t, off, 4, 12_000)).toBeNull()
    expect(clickAt(t, on, 4, 12_000)).toMatchObject({ countIn: false, inBar: 0 })
  })

  it('agrees with clicksOfIteration on where every click is', () => {
    const t = playing({ countIn: 4, loop: true })
    const total = 6 // a whole number of beats, so go-through n starts n × total beats on
    for (const iteration of [0, 1, 2]) {
      for (const click of clicksOfIteration(t, on, total, iteration)) {
        const ms = t.startAt + (iteration * total + click.beat) * beatMs(t.bpm) + 1
        expect(clickAt(t, on, total, ms)).toMatchObject({ index: click.index, accent: click.accent, countIn: click.countIn })
      }
    }
  })
})
