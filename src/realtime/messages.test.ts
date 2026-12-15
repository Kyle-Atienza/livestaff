import { describe, expect, it } from 'vitest'
import { maryHadALittleLamb } from '@/music/seed'
import {
  EVENT_DISPLAY,
  EVENT_METRONOME,
  EVENT_PING,
  EVENT_PONG,
  EVENT_SCORE,
  EVENT_TRANSPORT,
  parseDisplay,
  parseMetronome,
  parsePing,
  parsePong,
  parseScoreMessage,
  parseTransport,
  roomChannelName,
} from '@/realtime/messages'

const wire = (value: unknown) => JSON.parse(JSON.stringify(value)) as unknown

describe('room messages', () => {
  it('names the channel after the room code', () => {
    expect(roomChannelName('4821')).toBe('room:4821')
    expect(EVENT_SCORE).toBe('score')
  })

  it('reads a score message', () => {
    expect(parseScoreMessage(wire({ score: maryHadALittleLamb }))).toEqual({ score: maryHadALittleLamb })
  })

  it('keeps changedNoteId when it points at a note in the score', () => {
    const id = maryHadALittleLamb.notes[3].id
    expect(parseScoreMessage(wire({ score: maryHadALittleLamb, changedNoteId: id }))).toEqual({
      score: maryHadALittleLamb,
      changedNoteId: id,
    })
  })

  it('ignores a changedNoteId that is not in the score, or not a string', () => {
    expect(parseScoreMessage(wire({ score: maryHadALittleLamb, changedNoteId: 'ghost' }))).toEqual({ score: maryHadALittleLamb })
    expect(parseScoreMessage(wire({ score: maryHadALittleLamb, changedNoteId: 5 }))).toEqual({ score: maryHadALittleLamb })
  })

  it.each([
    ['null', null],
    ['text', 'hello'],
    ['an empty object', {}],
    ['a score that is not valid', { score: { title: 'x' } }],
    ['the score at the top level instead of under "score"', maryHadALittleLamb],
  ])('drops %s', (_name, payload) => {
    expect(parseScoreMessage(wire(payload))).toBeNull()
  })
})

describe('event names', () => {
  it('match the spec', () => {
    expect([EVENT_SCORE, EVENT_DISPLAY, EVENT_TRANSPORT, EVENT_METRONOME]).toEqual(['score', 'display', 'transport', 'metronome'])
    expect([EVENT_PING, EVENT_PONG]).toEqual(['ping', 'pong'])
  })
})

describe('parseDisplay', () => {
  it('reads both switches', () => {
    expect(parseDisplay({ showNoteNames: true, followMusic: false })).toEqual({ showNoteNames: true, followMusic: false, section: null, highlights: [] })
  })

  it('drops extra properties', () => {
    expect(parseDisplay({ showNoteNames: true, followMusic: true, evil: 1 })).toEqual({ showNoteNames: true, followMusic: true, section: null, highlights: [] })
  })

  it.each([null, 'x', [], {}, { showNoteNames: true }, { showNoteNames: 'yes', followMusic: true }, { showNoteNames: 1, followMusic: 0 }])(
    'rejects %j',
    (payload) => {
      expect(parseDisplay(payload)).toBeNull()
    },
  )
})

describe('parseTransport', () => {
  const good = { action: 'play', startAt: 1_800_000_000_000, bpm: 100, loop: false, sound: true, section: null, voice: 'piano', countIn: 0 }

  it('reads a play and a stop', () => {
    expect(parseTransport(good)).toEqual(good)
    expect(parseTransport({ ...good, action: 'stop' })?.action).toBe('stop')
  })

  it.each([
    ['an unknown action', { ...good, action: 'pause' }],
    ['a missing start', { ...good, startAt: undefined }],
    ['a start as text', { ...good, startAt: '1800000000000' }],
    ['a negative start', { ...good, startAt: -1 }],
    ['an impossible start', { ...good, startAt: 1e15 }],
    ['NaN as a start', { ...good, startAt: Number.NaN }],
    ['a tempo that is too slow', { ...good, bpm: 39 }],
    ['a tempo that is too fast', { ...good, bpm: 201 }],
    ['loop as text', { ...good, loop: 'no' }],
    ['no sound flag', { ...good, sound: undefined }],
    ['a negative count-in', { ...good, countIn: -1 }],
    ['half a beat of count-in', { ...good, countIn: 1.5 }],
    ['a count-in longer than two bars of 12', { ...good, countIn: 25 }],
    ['a count-in as text', { ...good, countIn: '4' }],
    ['nothing', null],
  ])('rejects %s', (_name, payload) => {
    expect(parseTransport(payload)).toBeNull()
  })

  it('reads the count-in, in beats before the start', () => {
    expect(parseTransport({ ...good, countIn: 4 })?.countIn).toBe(4)
    expect(parseTransport({ ...good, countIn: 8 })?.countIn).toBe(8)
    expect(parseTransport({ ...good, countIn: 24 })?.countIn).toBe(24)
  })

  it('treats a message from an older teacher screen (no count-in) as no count-in', () => {
    const { countIn: _gone, ...older } = good
    expect(parseTransport(older)?.countIn).toBe(0)
  })
})

describe('parseMetronome', () => {
  const good = { on: true, beatsPerBar: 3, countInBars: 2, click: 'wood' }

  it('reads a metronome', () => {
    expect(parseMetronome(good)).toEqual(good)
    expect(parseMetronome({ ...good, on: false })?.on).toBe(false)
  })

  it('accepts every click sound', () => {
    for (const click of ['click', 'wood', 'beep']) expect(parseMetronome({ ...good, click })).not.toBeNull()
  })

  it('accepts no count-in, one bar or two', () => {
    for (const countInBars of [0, 1, 2]) expect(parseMetronome({ ...good, countInBars })?.countInBars).toBe(countInBars)
  })

  it.each([
    ['an unknown click sound', { ...good, click: 'cowbell' }],
    ['zero beats per bar', { ...good, beatsPerBar: 0 }],
    ['half a beat per bar', { ...good, beatsPerBar: 2.5 }],
    ['too many beats per bar', { ...good, beatsPerBar: 13 }],
    ['three bars of count-in', { ...good, countInBars: 3 }],
    ['a negative count-in', { ...good, countInBars: -1 }],
    ['a count-in as the old yes/no', { ...good, countInBars: true }],
    ['no count-in field', { ...good, countInBars: undefined }],
    ['on as a number', { ...good, on: 1 }],
    ['an array', []],
  ])('rejects %s', (_name, payload) => {
    expect(parseMetronome(payload)).toBeNull()
  })
})

describe('ping and pong', () => {
  it('read a good ping and pong', () => {
    expect(parsePing({ from: 'abc123', t0: 1_800_000_000_000.5 })).toEqual({ from: 'abc123', t0: 1_800_000_000_000.5 })
    expect(parsePong({ to: 'abc123', t0: 5, t1: 9 })).toEqual({ to: 'abc123', t0: 5, t1: 9 })
  })

  it.each([
    ['no sender', { t0: 5 }],
    ['an empty sender', { from: '', t0: 5 }],
    ['a huge sender', { from: 'x'.repeat(65), t0: 5 }],
    ['a time as text', { from: 'a', t0: '5' }],
    ['a negative time', { from: 'a', t0: -5 }],
  ])('drop a ping with %s', (_name, payload) => {
    expect(parsePing(payload)).toBeNull()
  })

  it('drop a pong that is missing something', () => {
    expect(parsePong({ to: 'a', t0: 5 })).toBeNull()
    expect(parsePong({ t0: 5, t1: 6 })).toBeNull()
    expect(parsePong({ to: 'a', t0: 'x', t1: 6 })).toBeNull()
  })
})

describe('a marked section and the instrument, off the wire', () => {
  const display = { showNoteNames: false, followMusic: true }
  const transport = { action: 'play', startAt: 1_800_000_000_000, bpm: 100, loop: true, sound: true }

  it('reads a section in display and in transport', () => {
    expect(parseDisplay({ ...display, section: { from: 4, to: 8 } })?.section).toEqual({ from: 4, to: 8 })
    expect(parseTransport({ ...transport, section: { from: 2, to: 5.5 }, voice: 'guitar' })).toMatchObject({
      section: { from: 2, to: 5.5 },
      voice: 'guitar',
    })
  })

  it('treats a message from an older teacher screen (no section, no instrument) as no section and the piano', () => {
    expect(parseDisplay(display)?.section).toBeNull()
    expect(parseTransport(transport)).toMatchObject({ section: null, voice: 'piano' })
    expect(parseDisplay({ ...display, section: null })?.section).toBeNull()
  })

  it('reads every instrument and drops any other', () => {
    for (const voice of ['piano', 'guitar', 'epiano']) expect(parseTransport({ ...transport, voice })?.voice).toBe(voice)
    expect(parseTransport({ ...transport, voice: 'kazoo' })).toBeNull()
    expect(parseTransport({ ...transport, voice: 3 })).toBeNull()
  })

  it.each([
    ['text', 'bars 1-2'],
    ['no end', { from: 1 }],
    ['an end before the start', { from: 4, to: 2 }],
    ['an empty range', { from: 4, to: 4 }],
    ['a negative start', { from: -1, to: 2 }],
    ['text for numbers', { from: '1', to: '2' }],
    ['NaN', { from: Number.NaN, to: 3 }],
    ['Infinity', { from: 0, to: Number.POSITIVE_INFINITY }],
    ['a range longer than any score', { from: 0, to: 9000 }],
    ['an array', [1, 2]],
  ])('drops a message whose section is %s', (_name, section) => {
    expect(parseDisplay({ ...display, section })).toBeNull()
    expect(parseTransport({ ...transport, section })).toBeNull()
  })

  it('rebuilds the section field by field', () => {
    expect(parseDisplay({ ...display, section: { from: 1, to: 2, evil: true } })?.section).toEqual({ from: 1, to: 2 })
  })
})

describe('highlights off the wire', () => {
  const display = { showNoteNames: false, followMusic: true }

  it('reads a list of coloured bands', () => {
    const highlights = [
      { from: 0, to: 4, color: 'yellow' },
      { from: 6, to: 8.5, color: 'purple' },
    ]
    expect(parseDisplay({ ...display, highlights })?.highlights).toEqual(highlights)
  })

  it('treats a message from an older teacher screen (no highlights at all) as none', () => {
    expect(parseDisplay(display)?.highlights).toEqual([])
    expect(parseDisplay({ ...display, highlights: null })?.highlights).toEqual([])
    expect(parseDisplay({ ...display, highlights: [] })?.highlights).toEqual([])
  })

  it('leaves out a colour it does not know, so a newer teacher screen with more colours still works', () => {
    const highlights = [
      { from: 0, to: 4, color: 'turquoise' },
      { from: 4, to: 8, color: 'green' },
    ]
    expect(parseDisplay({ ...display, highlights })?.highlights).toEqual([{ from: 4, to: 8, color: 'green' }])
  })

  it('rebuilds each band field by field', () => {
    expect(parseDisplay({ ...display, highlights: [{ from: 1, to: 2, color: 'pink', evil: true }] })?.highlights).toEqual([
      { from: 1, to: 2, color: 'pink' },
    ])
  })

  it.each([
    ['text', 'all of it'],
    ['an object', { from: 0, to: 4, color: 'yellow' }],
    ['a band that is text', ['yellow']],
    ['a band with no end', [{ from: 1, color: 'yellow' }]],
    ['a band that ends before it starts', [{ from: 4, to: 2, color: 'yellow' }]],
    ['a band longer than any score', [{ from: 0, to: 9000, color: 'yellow' }]],
    ['a negative start', [{ from: -1, to: 2, color: 'yellow' }]],
    ['NaN', [{ from: Number.NaN, to: 2, color: 'yellow' }]],
    ['null among the bands', [null]],
    ['more bands than a lesson holds', Array.from({ length: 201 }, (_, i) => ({ from: i, to: i + 1, color: 'yellow' }))],
  ])('drops a message whose highlights are %s', (_name, highlights) => {
    expect(parseDisplay({ ...display, highlights })).toBeNull()
  })
})
