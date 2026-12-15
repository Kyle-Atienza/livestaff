import { isHighlightColor, MAX_HIGHLIGHTS, type Highlight } from '@/music/highlights'
import { CLICK_SOUNDS, isCountInBars, type ClickSound, type MetronomeState } from '@/music/metronome'
import type { TransportState } from '@/music/playhead'
import { MAX_SECTION_BEAT, type BeatRange } from '@/music/section'
import { MAX_BPM, MIN_BPM, type Score } from '@/music/types'
import { isRecord, parseScore } from '@/music/validate'
import { DEFAULT_VOICE, isVoice } from '@/music/voice'

/**
 * What goes over the room's channel. The teacher sends the lesson; students only listen,
 * except for the small `ping` they use to find out how far their clock is from the teacher's.
 * Payloads are small and complete: the whole state every time, never a diff.
 * Nothing here is sent per beat: the metronome and the playing music are described once by a start time.
 */

export const EVENT_SCORE = 'score'
export const EVENT_DISPLAY = 'display'
export const EVENT_TRANSPORT = 'transport'
export const EVENT_METRONOME = 'metronome'
export const EVENT_PING = 'ping'
export const EVENT_PONG = 'pong'

export type ScoreMessage = {
  score: Score
  /** The note the teacher just changed, so a student screen can flag it as new. Optional. */
  changedNoteId?: string
}

/** Every device in a lesson joins the same channel, named after the 4-digit room code. */
export const roomChannelName = (code: string) => `room:${code}`

/** A `score` payload that came off the wire, or null if it is not exactly a valid one. */
export function parseScoreMessage(payload: unknown): ScoreMessage | null {
  if (!isRecord(payload)) return null
  const score = parseScore(payload.score)
  if (score === null) return null
  const { changedNoteId } = payload
  if (typeof changedNoteId === 'string' && score.notes.some((note) => note.id === changedNoteId)) {
    return { score, changedNoteId }
  }
  return { score }
}

/**
 * What students see on the staff: the letter circles, whether the screen follows the music, the section marked for practice,
 * and the highlights (coloured bands behind stretches of the music, in beats like the section).
 */
export type DisplayMessage = { showNoteNames: boolean; followMusic: boolean; section: BeatRange | null; highlights: readonly Highlight[] }

export type TransportMessage = TransportState
export type MetronomeMessage = MetronomeState

/** Student → teacher: "what time is it for you?" `from` is a random id so a student can pick out its own answer. */
export type PingMessage = { from: string; t0: number }
/** Teacher → everyone: the answer, with the teacher's clock reading in `t1`. */
export type PongMessage = { to: string; t0: number; t1: number }

const MAX_BEATS_PER_BAR = 12
/** The longest count-in a message may ask for: two bars of the longest bar. */
const MAX_COUNT_IN_BEATS = 2 * MAX_BEATS_PER_BAR
const MAX_FROM_LENGTH = 64

/** A time in ms since 1970, on someone's clock: finite, not negative, not absurd. */
const isTime = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value < 1e14
const isBpm = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= MIN_BPM && value <= MAX_BPM
const isClick = (value: unknown): value is ClickSound => CLICK_SOUNDS.some((sound) => sound === value)
const isShortText = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= MAX_FROM_LENGTH

/**
 * A marked section off the wire: a range of beats, or null for none. `undefined` means the value is not a valid section.
 * A message with no section at all (an older teacher screen) counts as "none" rather than as broken.
 */
function readSection(value: unknown): BeatRange | null | undefined {
  if (value === undefined || value === null) return null
  if (!isRecord(value)) return undefined
  const { from, to } = value
  if (typeof from !== 'number' || typeof to !== 'number' || !Number.isFinite(from) || !Number.isFinite(to)) return undefined
  if (from < 0 || to <= from || to > MAX_SECTION_BEAT) return undefined
  return { from, to }
}

/**
 * The highlights off the wire: a list of `{ from, to, color }`. `undefined` means the value is not a valid list; a message with
 * none at all (an older teacher screen) counts as "no highlights". A colour this screen does not know is left out, not an error,
 * so a newer teacher screen with more colours still works here.
 */
function readHighlights(value: unknown): Highlight[] | undefined {
  if (value === undefined || value === null) return []
  if (!Array.isArray(value) || value.length > MAX_HIGHLIGHTS) return undefined
  const highlights: Highlight[] = []
  for (const item of value) {
    if (!isRecord(item)) return undefined
    const range = readSection(item)
    if (range === undefined || range === null) return undefined
    if (isHighlightColor(item.color)) highlights.push({ ...range, color: item.color })
  }
  return highlights
}

export function parseDisplay(payload: unknown): DisplayMessage | null {
  if (!isRecord(payload)) return null
  const { showNoteNames, followMusic } = payload
  if (typeof showNoteNames !== 'boolean' || typeof followMusic !== 'boolean') return null
  const section = readSection(payload.section)
  const highlights = readHighlights(payload.highlights)
  return section === undefined || highlights === undefined ? null : { showNoteNames, followMusic, section, highlights }
}

export function parseTransport(payload: unknown): TransportMessage | null {
  if (!isRecord(payload)) return null
  const { action, startAt, bpm, loop, sound } = payload
  if (action !== 'play' && action !== 'stop') return null
  if (!isTime(startAt) || !isBpm(bpm)) return null
  if (typeof loop !== 'boolean' || typeof sound !== 'boolean') return null
  const section = readSection(payload.section)
  if (section === undefined) return null
  // An older teacher screen sends no instrument (it played the music on the piano) and no count-in.
  const { voice = DEFAULT_VOICE, countIn = 0 } = payload
  if (!isVoice(voice)) return null
  if (typeof countIn !== 'number' || !Number.isInteger(countIn) || countIn < 0 || countIn > MAX_COUNT_IN_BEATS) return null
  return { action, startAt, bpm, loop, sound, section, voice, countIn }
}

export function parseMetronome(payload: unknown): MetronomeMessage | null {
  if (!isRecord(payload)) return null
  const { on, beatsPerBar, countInBars, click } = payload
  if (typeof on !== 'boolean' || !isCountInBars(countInBars) || !isClick(click)) return null
  if (typeof beatsPerBar !== 'number' || !Number.isInteger(beatsPerBar) || beatsPerBar < 1 || beatsPerBar > MAX_BEATS_PER_BAR) return null
  return { on, beatsPerBar, countInBars, click }
}

export function parsePing(payload: unknown): PingMessage | null {
  if (!isRecord(payload)) return null
  const { from, t0 } = payload
  return isShortText(from) && isTime(t0) ? { from, t0 } : null
}

export function parsePong(payload: unknown): PongMessage | null {
  if (!isRecord(payload)) return null
  const { to, t0, t1 } = payload
  return isShortText(to) && isTime(t0) && isTime(t1) ? { to, t0, t1 } : null
}
