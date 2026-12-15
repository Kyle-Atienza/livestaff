import { REALTIME_SUBSCRIBE_STATES } from '@supabase/supabase-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_METRONOME } from '@/music/metronome'
import { STOPPED } from '@/music/playhead'
import { maryHadALittleLamb } from '@/music/seed'
import type { Student } from '@/realtime/presence'
import {
  PRESENCE_JITTER_MS,
  SEND_INTERVAL_MS,
  SYNC_PINGS_AT_JOIN,
  SYNC_PING_GAP_MS,
  SYNC_REFRESH_MS,
  SYNC_RETRY_MS,
  joinAsStudent,
  joinAsTeacher,
  type ConnectionStatus,
  type RoomClient,
  type RoomState,
} from '@/realtime/room'

const { SUBSCRIBED, CLOSED, CHANNEL_ERROR, TIMED_OUT } = REALTIME_SUBSCRIBE_STATES

type Listener = { type: string; event: string; callback: (payload: unknown) => void }
type Sent = { type: string; event: string; payload: Record<string, unknown> }

/** Stands in for a Supabase channel: records what the code asks of it, and lets a test play the server. */
class FakeChannel {
  listeners: Listener[] = []
  sent: Sent[] = []
  tracked: unknown[] = []
  presence: unknown = {}
  private onStatus: ((state: REALTIME_SUBSCRIBE_STATES) => void) | undefined

  on(type: string, filter: { event: string }, callback: (payload: unknown) => void) {
    this.listeners.push({ type, event: filter.event, callback })
    return this
  }
  subscribe(callback: (state: REALTIME_SUBSCRIBE_STATES) => void) {
    this.onStatus = callback
    return this
  }
  send(message: Sent) {
    this.sent.push(message)
    return Promise.resolve('ok')
  }
  track(payload: unknown) {
    this.tracked.push(payload)
    return Promise.resolve('ok')
  }
  presenceState() {
    return this.presence
  }

  /** Test controls: the server says the channel is now in this state / a message arrives. */
  setState(state: REALTIME_SUBSCRIBE_STATES) {
    this.onStatus?.(state)
  }
  receive(type: string, event: string, payload: unknown) {
    this.listeners.filter((l) => l.type === type && l.event === event).forEach((l) => l.callback(payload))
  }
  /** Messages of one event that were sent, in order. */
  of(event: string) {
    return this.sent.filter((m) => m.event === event).map((m) => m.payload)
  }
  get events() {
    return this.sent.map((m) => m.event)
  }
}

function fakeClient() {
  const channels: FakeChannel[] = []
  const names: string[] = []
  const removed: FakeChannel[] = []
  const client = {
    channel: (name: string) => {
      names.push(name)
      const channel = new FakeChannel()
      channels.push(channel)
      return channel
    },
    removeChannel: (channel: FakeChannel) => {
      removed.push(channel)
      return Promise.resolve('ok')
    },
  } as unknown as RoomClient
  return { client, channels, names, removed }
}

/** The teacher's state, which a test can change like Zustand would. Each part is replaced, never mutated. */
function fakeTeacherState() {
  let state: RoomState = {
    published: maryHadALittleLamb,
    display: { showNoteNames: false, followMusic: true, section: null, highlights: [] },
    metronome: DEFAULT_METRONOME,
    transport: STOPPED,
  }
  const listeners = new Set<() => void>()
  return {
    getState: () => state,
    onChange: (listener: () => void) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    set(next: Partial<RoomState>) {
      state = { ...state, ...next }
      listeners.forEach((l) => l())
    },
    listenerCount: () => listeners.size,
  }
}

const TEACHER_CLOCK = 1_800_000_000_000
const titleOf = (payload: Record<string, unknown> | undefined) => (payload?.score as { title: string } | undefined)?.title

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('joinAsTeacher', () => {
  function setup() {
    const { client, channels, names, removed } = fakeClient()
    const room = fakeTeacherState()
    const statuses: ConnectionStatus[] = []
    const lists: Student[][] = []
    const leave = joinAsTeacher(client, '4821', {
      ...room,
      onStatus: (s) => statuses.push(s),
      onStudents: (list) => lists.push(list),
      now: () => TEACHER_CLOCK,
    })
    const channel = channels[0]
    /** Joined, and the join's full send flushed and its throttle window passed. */
    const joined = () => {
      channel.setState(SUBSCRIBED)
      vi.advanceTimersByTime(1000)
      channel.sent.length = 0
    }
    return { channel, names, removed, room, statuses, lists, leave, joined }
  }

  it('joins the channel named after the room code', () => {
    expect(setup().names).toEqual(['room:4821'])
  })

  it('sends nothing until the channel is joined, then everything at once, in an order students can use', () => {
    const { channel, room } = setup()
    room.set({ published: { ...maryHadALittleLamb, title: 'edited before joining' } })
    expect(channel.sent).toEqual([])
    channel.setState(SUBSCRIBED)
    expect(channel.events).toEqual(['score', 'display', 'metronome', 'transport'])
    expect(titleOf(channel.of('score')[0])).toBe('edited before joining') // current state, not a stale copy
    expect((channel.of('score')[0].score as { notes: unknown[] }).notes).toHaveLength(maryHadALittleLamb.notes.length) // the whole score, not a diff
    expect(channel.of('transport')[0]).toMatchObject({ action: 'stop' }) // a stop is state too: it clears a stale "playing"
  })

  it('does not point at a changed note when it is only re-sending everything', () => {
    const { channel } = setup()
    channel.setState(SUBSCRIBED)
    expect(channel.of('score')[0]).not.toHaveProperty('changedNoteId')
  })

  it('sends only the part that changed', () => {
    const { channel, room, joined } = setup()
    joined()
    room.set({ display: { showNoteNames: true, followMusic: true, section: null, highlights: [] } })
    expect(channel.events).toEqual(['display'])
    expect(channel.of('display')[0]).toEqual({ showNoteNames: true, followMusic: true, section: null, highlights: [] })

    vi.advanceTimersByTime(1000)
    channel.sent.length = 0
    room.set({ metronome: { ...DEFAULT_METRONOME, on: true } })
    expect(channel.events).toEqual(['metronome'])

    vi.advanceTimersByTime(1000)
    channel.sent.length = 0
    room.set({ transport: { ...STOPPED, action: 'play', startAt: TEACHER_CLOCK + 300 } })
    expect(channel.events).toEqual(['transport'])
    expect(channel.of('transport')[0]).toMatchObject({ action: 'play', startAt: TEACHER_CLOCK + 300 })
  })

  it('sends a marked section (and clearing it) as a display change, and the section that is playing with the transport', () => {
    const { channel, room, joined } = setup()
    joined()
    room.set({ display: { showNoteNames: false, followMusic: true, section: { from: 4, to: 8 }, highlights: [] } })
    expect(channel.events).toEqual(['display'])
    expect(channel.of('display')[0]).toMatchObject({ section: { from: 4, to: 8 } })

    vi.advanceTimersByTime(1000)
    channel.sent.length = 0
    room.set({ transport: { ...STOPPED, action: 'play', startAt: TEACHER_CLOCK + 300, loop: true, section: { from: 4, to: 8 }, voice: 'guitar' } })
    expect(channel.of('transport')[0]).toMatchObject({ loop: true, section: { from: 4, to: 8 }, voice: 'guitar' })

    vi.advanceTimersByTime(1000)
    channel.sent.length = 0
    room.set({ display: { showNoteNames: false, followMusic: true, section: null, highlights: [] } })
    expect(channel.of('display')[0]).toMatchObject({ section: null })
  })

  it('sends the highlights (and taking them away) as a display change, with nothing else', () => {
    const { channel, room, joined } = setup()
    joined()
    const display = { showNoteNames: false, followMusic: true, section: null }
    room.set({ display: { ...display, highlights: [{ from: 2, to: 6, color: 'yellow' }] } })
    expect(channel.events).toEqual(['display'])
    expect(channel.of('display')[0]).toMatchObject({ highlights: [{ from: 2, to: 6, color: 'yellow' }] })

    vi.advanceTimersByTime(1000)
    channel.sent.length = 0
    room.set({ display: { ...display, highlights: [] } })
    expect(channel.events).toEqual(['display'])
    expect(channel.of('display')[0]).toMatchObject({ highlights: [] })
  })

  it('sends nothing when the state was replaced by the same parts', () => {
    const { channel, room, joined } = setup()
    joined()
    room.set({})
    vi.advanceTimersByTime(1000)
    expect(channel.sent).toEqual([])
  })

  it('sends one edit straight away, and points students at the note that changed', () => {
    const { channel, room, joined } = setup()
    joined()
    const notes = maryHadALittleLamb.notes.map((n, i) => (i === 3 ? { ...n, step: 6 } : n))
    room.set({ published: { ...maryHadALittleLamb, notes } })
    expect(channel.events).toEqual(['score'])
    expect(channel.of('score')[0]).toMatchObject({ changedNoteId: maryHadALittleLamb.notes[3].id })
  })

  it('folds a burst of edits into the first plus one with the latest score', () => {
    const { channel, room, joined } = setup()
    joined()
    for (let i = 1; i <= 8; i++) {
      room.set({ published: { ...maryHadALittleLamb, title: `edit ${i}` } })
      vi.advanceTimersByTime(5)
    }
    expect(channel.of('score')).toHaveLength(1)
    vi.advanceTimersByTime(SEND_INTERVAL_MS)
    expect(channel.of('score')).toHaveLength(2)
    expect(titleOf(channel.of('score')[1])).toBe('edit 8') // the last edit is never lost
  })

  it('keeps the wait short enough for the 200 ms promise', () => {
    expect(SEND_INTERVAL_MS).toBeLessThanOrEqual(100)
  })

  it('re-sends everything when a student joins, so someone arriving mid-lesson is brought up to date', () => {
    const { channel, room, joined } = setup()
    joined()
    room.set({ metronome: { ...DEFAULT_METRONOME, on: true } })
    vi.advanceTimersByTime(1000)
    channel.sent.length = 0

    channel.receive('presence', 'join', { key: 'student-1', newPresences: [] })
    expect(channel.events).toEqual(['score', 'display', 'metronome', 'transport'])
    expect(channel.of('metronome')[0]).toMatchObject({ on: true })
  })

  it('answers a whole class joining at once with one full send or two, not thirty', () => {
    const { channel, joined } = setup()
    joined()
    for (let i = 0; i < 30; i++) channel.receive('presence', 'join', { key: `s${i}` })
    vi.advanceTimersByTime(SEND_INTERVAL_MS * 2)
    expect(channel.of('score').length).toBeLessThanOrEqual(2)
    expect(channel.of('score').length).toBeGreaterThanOrEqual(1)
  })

  it('reports who is connected whenever presence syncs', () => {
    const { channel, lists } = setup()
    channel.presence = {
      k1: [{ name: 'Mia', device: 'iPad' }],
      k2: [{ name: 'Leo', device: 'iPhone' }],
    }
    channel.receive('presence', 'sync', {})
    expect(lists).toEqual([
      [
        { id: 'k2', name: 'Leo', device: 'iPhone', preview: false },
        { id: 'k1', name: 'Mia', device: 'iPad', preview: false },
      ],
    ])
    channel.presence = {}
    channel.receive('presence', 'sync', {})
    expect(lists[1]).toEqual([])
  })

  it('answers a student\'s clock ping with the teacher\'s time, addressed to that student', () => {
    const { channel, joined } = setup()
    joined()
    channel.receive('broadcast', 'ping', { payload: { from: 'abc', t0: 12345.5 } })
    expect(channel.of('pong')).toEqual([{ to: 'abc', t0: 12345.5, t1: TEACHER_CLOCK }])
  })

  it('ignores a ping that is malformed, or that arrives before the channel is joined', () => {
    const { channel, joined } = setup()
    channel.receive('broadcast', 'ping', { payload: { from: 'abc', t0: 1 } })
    joined()
    channel.receive('broadcast', 'ping', { payload: { t0: 1 } })
    channel.receive('broadcast', 'ping', { payload: 'hi' })
    expect(channel.of('pong')).toEqual([])
  })

  it('does not send while the connection is down, and sends the latest state when it comes back', () => {
    const { channel, room, joined } = setup()
    joined()
    channel.setState(CHANNEL_ERROR)
    room.set({ published: { ...maryHadALittleLamb, title: 'edited offline' } })
    vi.advanceTimersByTime(1000)
    expect(channel.sent).toEqual([])

    channel.setState(SUBSCRIBED)
    expect(channel.events).toEqual(['score', 'display', 'metronome', 'transport'])
    expect(titleOf(channel.of('score')[0])).toBe('edited offline')
  })

  it('reports live / offline as the connection changes', () => {
    const { channel, statuses } = setup()
    channel.setState(SUBSCRIBED)
    channel.setState(TIMED_OUT)
    channel.setState(SUBSCRIBED)
    channel.setState(CLOSED)
    expect(statuses).toEqual(['live', 'offline', 'live', 'offline'])
  })

  it('leaving removes the channel, stops listening and silences anything still waiting', () => {
    const { channel, room, removed, leave, statuses, joined } = setup()
    joined()
    room.set({ published: { ...maryHadALittleLamb, title: 'about to leave' } })
    room.set({ published: { ...maryHadALittleLamb, title: 'waiting in the throttle' } })
    channel.sent.length = 0

    leave()
    expect(removed).toEqual([channel])
    expect(room.listenerCount()).toBe(0)
    vi.advanceTimersByTime(1000)
    room.set({ published: { ...maryHadALittleLamb, title: 'after leaving' } })
    channel.receive('presence', 'join', { key: 'late' })
    channel.receive('broadcast', 'ping', { payload: { from: 'abc', t0: 1 } })
    expect(channel.sent).toEqual([])

    const before = statuses.length
    channel.setState(CLOSED) // the close that our own removal causes
    expect(statuses).toHaveLength(before)
  })
})

describe('joinAsStudent', () => {
  const wire = (value: unknown) => JSON.parse(JSON.stringify(value)) as unknown
  /** What the student's own clock reads, and how far it is behind the teacher's (so the true offset is `BEHIND`). */
  const BEHIND = 7_000
  let clock = TEACHER_CLOCK - BEHIND

  function setup(preview = false) {
    clock = TEACHER_CLOCK - BEHIND
    const { client, channels, names, removed } = fakeClient()
    const got = {
      scores: [] as unknown[],
      displays: [] as unknown[],
      metronomes: [] as unknown[],
      transports: [] as unknown[],
      offsets: [] as number[],
      statuses: [] as ConnectionStatus[],
    }
    const leave = joinAsStudent(client, '4821', {
      name: 'Mia',
      device: 'iPad',
      preview,
      onScore: (m) => got.scores.push(m),
      onDisplay: (m) => got.displays.push(m),
      onMetronome: (m) => got.metronomes.push(m),
      onTransport: (m) => got.transports.push(m),
      onOffset: (o) => got.offsets.push(o),
      onStatus: (s) => got.statuses.push(s),
      now: () => clock,
      random: () => 0.5,
      id: 'me',
    })
    return { channel: channels[0], names, removed, got, leave }
  }

  /** Teacher side of a ping, with `there` ms each way: answers the newest ping the student sent. */
  function answerLatestPing(channel: FakeChannel, there: number, back = there) {
    const ping = channel.of('ping').at(-1) as { from: string; t0: number }
    clock += there
    const t1 = ping.t0 + BEHIND + there
    clock += back
    channel.receive('broadcast', 'pong', { payload: { to: ping.from, t0: ping.t0, t1 } })
  }

  it('joins the same channel as the teacher', () => {
    expect(setup().names).toEqual(['room:4821'])
  })

  it('hands everything the teacher sends to the app', () => {
    const { channel, got } = setup()
    channel.receive('broadcast', 'score', { payload: wire({ score: maryHadALittleLamb }) })
    channel.receive('broadcast', 'display', {
      payload: { showNoteNames: true, followMusic: false, section: null, highlights: [{ from: 0, to: 4, color: 'pink' }] },
    })
    channel.receive('broadcast', 'metronome', { payload: wire({ ...DEFAULT_METRONOME, on: true, countInBars: 2 }) })
    channel.receive('broadcast', 'transport', { payload: wire({ ...STOPPED, action: 'play', startAt: 5 }) })
    expect(got.scores).toEqual([{ score: maryHadALittleLamb }])
    expect(got.displays).toEqual([
      { showNoteNames: true, followMusic: false, section: null, highlights: [{ from: 0, to: 4, color: 'pink' }] },
    ])
    expect(got.metronomes).toEqual([{ ...DEFAULT_METRONOME, on: true, countInBars: 2 }])
    expect(got.transports).toEqual([{ ...STOPPED, action: 'play', startAt: 5 }])
  })

  it('ignores messages that are not valid, and keeps working afterwards', () => {
    const { channel, got } = setup()
    for (const payload of [null, 'hi', {}, { score: { title: 'x' } }, { score: { ...maryHadALittleLamb, notes: [{ id: 1 }] } }]) {
      channel.receive('broadcast', 'score', { payload: wire(payload) })
    }
    channel.receive('broadcast', 'display', { payload: { showNoteNames: 'yes' } })
    channel.receive('broadcast', 'metronome', { payload: { ...DEFAULT_METRONOME, countInBars: 3 } })
    channel.receive('broadcast', 'transport', { payload: { action: 'explode' } })
    expect(got.scores).toEqual([])
    expect(got.displays).toEqual([])
    expect(got.metronomes).toEqual([])
    expect(got.transports).toEqual([])
    channel.receive('broadcast', 'score', { payload: wire({ score: maryHadALittleLamb }) })
    expect(got.scores).toHaveLength(1)
  })

  it('announces itself once joined, after a short random pause, and again after reconnecting', () => {
    const { channel } = setup()
    expect(channel.tracked).toEqual([])
    channel.setState(SUBSCRIBED)
    expect(channel.tracked).toEqual([]) // not yet: the pause spreads a whole class out
    vi.advanceTimersByTime(PRESENCE_JITTER_MS)
    expect(channel.tracked).toEqual([{ name: 'Mia', device: 'iPad' }])
    channel.setState(CLOSED)
    channel.setState(SUBSCRIBED)
    vi.advanceTimersByTime(PRESENCE_JITTER_MS)
    expect(channel.tracked).toHaveLength(2)
  })

  it("marks the teacher's own preview tab so it is not counted as a student", () => {
    const { channel } = setup(true)
    channel.setState(SUBSCRIBED)
    vi.advanceTimersByTime(PRESENCE_JITTER_MS)
    expect(channel.tracked).toEqual([{ name: 'Mia', device: 'iPad', preview: true }])
  })

  it('announces itself only once however long it stays', () => {
    const { channel } = setup()
    channel.setState(SUBSCRIBED)
    vi.advanceTimersByTime(10 * SYNC_REFRESH_MS)
    expect(channel.tracked).toHaveLength(1) // presence updates are rationed per client, so never repeat
  })

  it('asks the teacher for the time a few times at once, then once a minute', () => {
    const { channel } = setup()
    channel.setState(SUBSCRIBED)
    vi.advanceTimersByTime(SYNC_PINGS_AT_JOIN * SYNC_PING_GAP_MS + 1000)
    expect(channel.of('ping')).toHaveLength(SYNC_PINGS_AT_JOIN)
    expect(channel.of('ping')[0]).toMatchObject({ from: 'me' })
    vi.advanceTimersByTime(SYNC_REFRESH_MS * 3)
    expect(channel.of('ping').length).toBeGreaterThanOrEqual(SYNC_PINGS_AT_JOIN + 3)
  })

  it('keeps asking every few seconds while nobody answers (the teacher is not here yet), and stops once somebody does', () => {
    const { channel, got } = setup()
    channel.setState(SUBSCRIBED)
    vi.advanceTimersByTime(SYNC_PINGS_AT_JOIN * SYNC_PING_GAP_MS + 10 * SYNC_RETRY_MS)
    expect(channel.of('ping').length).toBeGreaterThanOrEqual(SYNC_PINGS_AT_JOIN + 9) // not just the first three
    expect(got.offsets).toEqual([])

    answerLatestPing(channel, 40)
    expect(got.offsets).toHaveLength(1)
    channel.sent.length = 0
    vi.advanceTimersByTime(5 * SYNC_RETRY_MS) // measured: no more nagging until the minute refresh
    expect(channel.of('ping')).toEqual([])
    vi.advanceTimersByTime(SYNC_REFRESH_MS)
    expect(channel.of('ping').length).toBeGreaterThanOrEqual(1)
  })

  it('asks at once when the teacher turns up (their first messages arrive), but only once for the burst', () => {
    const { channel, got } = setup()
    channel.setState(SUBSCRIBED)
    vi.advanceTimersByTime(PRESENCE_JITTER_MS)
    channel.sent.length = 0
    clock += 2000 // the teacher turns up a while after our own pings went unanswered
    channel.receive('broadcast', 'score', { payload: wire({ score: maryHadALittleLamb }) })
    channel.receive('broadcast', 'display', { payload: { showNoteNames: false, followMusic: true } })
    channel.receive('broadcast', 'transport', { payload: wire({ ...STOPPED }) })
    expect(channel.of('ping')).toHaveLength(1)
    answerLatestPing(channel, 40)
    expect(got.offsets).toHaveLength(1)
    channel.sent.length = 0
    clock += 5000
    channel.receive('broadcast', 'score', { payload: wire({ score: maryHadALittleLamb }) })
    expect(channel.of('ping')).toEqual([]) // already measured: later messages do not ask again
  })

  it('works out how far its clock is from the teacher\'s, and gets it exactly when the trip is even', () => {
    const { channel, got } = setup()
    channel.setState(SUBSCRIBED)
    vi.advanceTimersByTime(300)
    answerLatestPing(channel, 40)
    expect(got.offsets).toHaveLength(1)
    expect(got.offsets[0]).toBeCloseTo(BEHIND)
  })

  it('keeps the measurement from the quickest round trip', () => {
    const { channel, got } = setup()
    channel.setState(SUBSCRIBED)
    vi.advanceTimersByTime(300)
    answerLatestPing(channel, 150, 20) // slow and lopsided: a poor measurement
    const poor = got.offsets.at(-1)!
    vi.advanceTimersByTime(SYNC_PING_GAP_MS)
    answerLatestPing(channel, 12) // quick and even
    const good = got.offsets.at(-1)!
    expect(Math.abs(good - BEHIND)).toBeLessThan(Math.abs(poor - BEHIND))
    expect(good).toBeCloseTo(BEHIND)
    vi.advanceTimersByTime(SYNC_PING_GAP_MS)
    answerLatestPing(channel, 200, 20) // a slow one later does not make it worse
    expect(got.offsets.at(-1)).toBeCloseTo(BEHIND)
  })

  it('ignores answers meant for other students, stale ones, and malformed ones', () => {
    const { channel, got } = setup()
    channel.setState(SUBSCRIBED)
    vi.advanceTimersByTime(300)
    const ping = channel.of('ping')[0] as { t0: number }
    channel.receive('broadcast', 'pong', { payload: { to: 'someone-else', t0: ping.t0, t1: ping.t0 + BEHIND } })
    channel.receive('broadcast', 'pong', { payload: { to: 'me', t0: ping.t0 } })
    clock += 60_000
    channel.receive('broadcast', 'pong', { payload: { to: 'me', t0: ping.t0, t1: ping.t0 + BEHIND } }) // a minute late
    expect(got.offsets).toEqual([])
  })

  it('is read-only: it never sends music, and does not listen to other students', () => {
    const { channel } = setup()
    channel.setState(SUBSCRIBED)
    vi.advanceTimersByTime(60_000)
    expect(channel.events.every((event) => event === 'ping')).toBe(true) // the clock question is all it ever asks
    expect(channel.listeners.map((l) => l.type).every((type) => type === 'broadcast')).toBe(true)
    expect(channel.listeners.map((l) => l.event).sort()).toEqual(['display', 'metronome', 'pong', 'score', 'transport'])
  })

  it('reports its connection status', () => {
    const { channel, got } = setup()
    channel.setState(SUBSCRIBED)
    channel.setState(CHANNEL_ERROR)
    expect(got.statuses).toEqual(['live', 'offline'])
  })

  it('stops asking while the connection is down', () => {
    const { channel } = setup()
    channel.setState(SUBSCRIBED)
    channel.setState(CLOSED)
    vi.advanceTimersByTime(5 * SYNC_REFRESH_MS)
    expect(channel.of('ping')).toEqual([])
    expect(channel.tracked).toEqual([])
  })

  it('leaving removes the channel, cancels its timers and ignores anything that arrives later', () => {
    const { channel, removed, got, leave } = setup()
    channel.setState(SUBSCRIBED)
    leave()
    expect(removed).toEqual([channel])
    vi.advanceTimersByTime(5 * SYNC_REFRESH_MS)
    channel.receive('broadcast', 'score', { payload: wire({ score: maryHadALittleLamb }) })
    expect(got.scores).toEqual([])
    expect(channel.sent).toEqual([])
    expect(channel.tracked).toEqual([])
  })
})
