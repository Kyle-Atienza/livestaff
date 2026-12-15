import { REALTIME_SUBSCRIBE_STATES, type SupabaseClient } from '@supabase/supabase-js'
import { changedNoteId } from '@/music/changes'
import { newId } from '@/music/id'
import type { Score } from '@/music/types'
import { bestOffset, nowMs, type PingSample } from '@/realtime/clock'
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
  type DisplayMessage,
  type MetronomeMessage,
  type ScoreMessage,
  type TransportMessage,
} from '@/realtime/messages'
import { parseStudents, type Student } from '@/realtime/presence'
import { createThrottle } from '@/realtime/throttle'

/**
 * Joining a lesson's channel, as plain functions with no React in them (so they can be tested with a pretend client).
 * `useRoom.ts` wraps these for the pages. Both return a function that leaves the room.
 */

/** Just the two things we use, so a test can stand in for the real client. */
export type RoomClient = Pick<SupabaseClient, 'channel' | 'removeChannel'>

export type ConnectionStatus = 'connecting' | 'live' | 'offline'

/** Longest wait before an edit reaches students. One edit goes out at once; a burst is sent about this often. */
export const SEND_INTERVAL_MS = 100

/**
 * Students tell the teacher they are here after a random pause up to this long: Supabase's free plan allows
 * only about 20 presence updates a second, and a class tapping "Join" together should not trip it.
 */
export const PRESENCE_JITTER_MS = 1000

/**
 * A student asks the teacher for the time this many times after joining (pause between asks), then once a minute.
 * If nobody has answered by then (the teacher has not opened the room yet, or is reloading), it keeps asking every
 * SYNC_RETRY_MS until someone does: without the teacher's time a student can neither hear nor see the music play.
 */
export const SYNC_PINGS_AT_JOIN = 3
export const SYNC_PING_GAP_MS = 1200
export const SYNC_RETRY_MS = 3000
export const SYNC_REFRESH_MS = 60_000
/** Asking again the moment the teacher turns up must not turn a burst of messages into a burst of pings. */
const MIN_PING_GAP_MS = 1000
/** Only the latest few answers matter; older ones say less about the clocks now. */
const MAX_SAMPLES = 8
/** An answer that took longer than this is too old to say anything. */
const STALE_PONG_MS = 10_000

function toStatus(state: REALTIME_SUBSCRIBE_STATES): ConnectionStatus {
  return state === REALTIME_SUBSCRIBE_STATES.SUBSCRIBED ? 'live' : 'offline'
}

/** Everything the teacher shares. Each part is a separate object so a change is spotted by `!==`, with no deep comparing. */
export type RoomState = {
  /** The score students have: the teacher's, or the last one sent when Live edits is off. */
  published: Score
  display: DisplayMessage
  metronome: MetronomeMessage
  transport: TransportMessage
}

type TeacherOptions = {
  getState: () => RoomState
  /** Call `listener` after any change to the state. Returns a function that stops listening. */
  onChange: (listener: () => void) => () => void
  onStatus: (status: ConnectionStatus) => void
  onStudents: (students: Student[]) => void
  /** The teacher's clock. Replaceable for tests. */
  now?: () => number
}

/**
 * Teacher side. Sends whichever parts of the state changed (the score, the display switches, the metronome,
 * the transport), and everything again when a student joins, so someone arriving mid-lesson is brought up to date.
 * Also answers students' clock pings and reports who is connected.
 */
export function joinAsTeacher(client: RoomClient, code: string, options: TeacherOptions): () => void {
  const channel = client.channel(roomChannelName(code))
  const now = options.now ?? nowMs
  let active = true
  let subscribed = false
  /** What students have been sent so far. */
  let sent: Partial<RoomState> = {}
  /** Send everything, not just what changed (first join, a student arriving, the connection coming back). */
  let sendAll = true

  const send = (event: string, payload: unknown) => {
    channel.send({ type: 'broadcast', event, payload }).catch(() => undefined)
  }

  const flush = () => {
    // Before the channel is joined the client would fall back to slow HTTP; the join itself triggers a full send.
    if (!active || !subscribed) return
    const state = options.getState()
    const all = sendAll
    sendAll = false

    if (all || state.published !== sent.published) {
      // Point students at what just changed, but only for a real edit, not when re-sending everything.
      const changed = all || !sent.published ? undefined : changedNoteId(sent.published.notes, state.published.notes)
      const message: ScoreMessage = changed === undefined ? { score: state.published } : { score: state.published, changedNoteId: changed }
      send(EVENT_SCORE, message)
    }
    if (all || state.display !== sent.display) send(EVENT_DISPLAY, state.display)
    if (all || state.metronome !== sent.metronome) send(EVENT_METRONOME, state.metronome)
    // Last, so students already have the notes the transport refers to.
    if (all || state.transport !== sent.transport) send(EVENT_TRANSPORT, state.transport)
    sent = state
  }
  const throttled = createThrottle(flush, SEND_INTERVAL_MS)

  // Presence tells us who is here. Someone joining gets the full state; several arriving together share one send.
  channel.on('presence', { event: 'join' }, () => {
    sendAll = true
    throttled.call()
  })
  channel.on('presence', { event: 'sync' }, () => {
    if (active) options.onStudents(parseStudents(channel.presenceState()))
  })

  // A student asking what time it is on our clock (the heart of keeping the metronome together).
  channel.on('broadcast', { event: EVENT_PING }, ({ payload }) => {
    const ping = parsePing(payload)
    if (ping !== null && active && subscribed) send(EVENT_PONG, { to: ping.from, t0: ping.t0, t1: now() })
  })

  channel.subscribe((state) => {
    if (!active) return
    subscribed = state === REALTIME_SUBSCRIBE_STATES.SUBSCRIBED
    options.onStatus(toStatus(state))
    if (subscribed) {
      sendAll = true // first join, and again after a dropped connection comes back
      flush()
    }
  })
  const stopListening = options.onChange(throttled.call)

  return () => {
    active = false
    stopListening()
    throttled.cancel()
    void client.removeChannel(channel)
  }
}

type StudentOptions = {
  /** Shown to the teacher in the list of connected devices. */
  name: string
  device: string
  /** The teacher looking at their own student screen: listed apart from the real students. */
  preview?: boolean
  onScore: (message: ScoreMessage) => void
  onDisplay: (display: DisplayMessage) => void
  onMetronome: (metronome: MetronomeMessage) => void
  onTransport: (transport: TransportMessage) => void
  /** The teacher's clock minus ours, in ms: new every time a better measurement comes in. */
  onOffset: (offset: number) => void
  onStatus: (status: ConnectionStatus) => void
  /** This device's clock, a random number 0–1, and an id for this visit. Replaceable for tests. */
  now?: () => number
  random?: () => number
  id?: string
}

/**
 * Student side: listens for what the teacher sends (read-only: a student never sends music),
 * announces itself by presence, and measures how far its clock is from the teacher's.
 */
export function joinAsStudent(client: RoomClient, code: string, options: StudentOptions): () => void {
  const channel = client.channel(roomChannelName(code))
  const now = options.now ?? nowMs
  const random = options.random ?? Math.random
  const myId = options.id ?? newId()
  let active = true
  let timers: ReturnType<typeof setTimeout>[] = []
  const samples: PingSample[] = []

  const later = (ms: number, run: () => void) => {
    timers.push(
      setTimeout(() => {
        if (active) run()
      }, ms),
    )
  }
  const stopTimers = () => {
    timers.forEach(clearTimeout)
    timers = []
  }

  channel.on('broadcast', { event: EVENT_SCORE }, ({ payload }) => {
    const message = parseScoreMessage(payload)
    if (active && message !== null) options.onScore(message)
    if (active) askIfUnsynced()
  })
  channel.on('broadcast', { event: EVENT_DISPLAY }, ({ payload }) => {
    const message = parseDisplay(payload)
    if (active && message !== null) options.onDisplay(message)
    if (active) askIfUnsynced()
  })
  channel.on('broadcast', { event: EVENT_METRONOME }, ({ payload }) => {
    const message = parseMetronome(payload)
    if (active && message !== null) options.onMetronome(message)
    if (active) askIfUnsynced()
  })
  channel.on('broadcast', { event: EVENT_TRANSPORT }, ({ payload }) => {
    const message = parseTransport(payload)
    if (active && message !== null) options.onTransport(message)
    if (active) askIfUnsynced()
  })
  channel.on('broadcast', { event: EVENT_PONG }, ({ payload }) => {
    const pong = parsePong(payload)
    if (!active || pong === null || pong.to !== myId) return // somebody else's answer
    const t2 = now()
    if (t2 < pong.t0 || t2 - pong.t0 > STALE_PONG_MS) return
    samples.push({ t0: pong.t0, t1: pong.t1, t2 })
    if (samples.length > MAX_SAMPLES) samples.shift()
    const offset = bestOffset(samples)
    if (offset !== null) options.onOffset(offset)
  })

  let lastPingAt = Number.NEGATIVE_INFINITY
  const ping = () => {
    lastPingAt = now()
    channel.send({ type: 'broadcast', event: EVENT_PING, payload: { from: myId, t0: lastPingAt } }).catch(() => undefined)
  }
  /** Any message from the teacher proves they are here: if we still have no measurement of their clock, ask right now. */
  const askIfUnsynced = () => {
    if (samples.length === 0 && now() - lastPingAt >= MIN_PING_GAP_MS) ping()
  }
  /** A few quick pings so the first measurement comes soon, then one a minute to follow any drift. */
  const startSyncing = () => {
    for (let i = 0; i < SYNC_PINGS_AT_JOIN; i++) later(random() * 400 + i * SYNC_PING_GAP_MS, ping)
    // Still no answer after those? Keep asking until there is one.
    const retry = () => {
      if (samples.length > 0) return
      ping()
      later(SYNC_RETRY_MS, retry)
    }
    later(SYNC_PINGS_AT_JOIN * SYNC_PING_GAP_MS + SYNC_RETRY_MS, retry)
    const refresh = () => {
      ping()
      later(SYNC_REFRESH_MS, refresh)
    }
    later(SYNC_PINGS_AT_JOIN * SYNC_PING_GAP_MS + SYNC_REFRESH_MS, refresh)
  }

  channel.subscribe((state) => {
    if (!active) return
    options.onStatus(toStatus(state))
    stopTimers()
    if (state !== REALTIME_SUBSCRIBE_STATES.SUBSCRIBED) return
    // Being present is what makes the teacher's screen send us the current state.
    later(random() * PRESENCE_JITTER_MS, () => {
      channel.track({ name: options.name, device: options.device, ...(options.preview ? { preview: true } : {}) }).catch(() => undefined)
    })
    startSyncing()
  })

  return () => {
    active = false
    stopTimers()
    void client.removeChannel(channel)
  }
}
