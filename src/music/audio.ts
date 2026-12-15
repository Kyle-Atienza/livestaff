import * as Tone from 'tone'
import { beatMs, clicksOfIteration, type ClickSound, type MetronomeState } from '@/music/metronome'
import { buildPlayback } from '@/music/playback'
import { elapsedBeats, type TransportState } from '@/music/playhead'
import type { Note } from '@/music/types'
import type { Voice } from '@/music/voice'
import { localToTeacher, nowMs, teacherToLocal } from '@/realtime/clock'

/**
 * Tone.js sound: the music and the metronome's clicks. All timing goes through Tone.getTransport()
 * (never setInterval), so it is sample-accurate and the tempo can change.
 *
 * Nothing here knows about "now": it is given a description ("the music starts at this teacher time", from
 * music/playhead.ts; the clicks sit on its beat grid, music/metronome.ts) plus this device's clock offset, and turns it
 * into sounds at exact audio times. The notes and the clicks are placed from the same start time with the same sums,
 * which is what keeps them together, and keeps a tablet across the room on the same beat as the teacher (and lets
 * one that joins late land on the right one).
 */

/** Share of a note's length that it sounds. The small gap lets repeated notes (E E E) be heard separately. */
const GATE = 0.9
/** A slurred note is held through its whole length and a little into the next note, so the two join without a gap. */
const LEGATO_GATE = 1.05

/** Pulses per quarter note: fine enough that rounding an event onto the tick grid costs well under a millisecond. */
const PPQ = 960

/** Things already on their way to the speakers this soon cannot be scheduled any more. */
const MIN_AHEAD_S = 0.02

/**
 * One reading of the audio clock against the wall clock, shared by everything scheduled close together. The audio
 * clock only moves in render steps (a few ms), so two separate readings a moment apart can differ by a step, and a
 * click and a note on the same beat could land on neighbouring ticks. Reading once makes them the same instant.
 */
let anchor: { audio: number; wall: number } | null = null
const ANCHOR_MAX_AGE_MS = 250

/** Audio-context time (seconds) at which this device's wall clock reads `localMs`, allowing for the output delay. */
function audioTimeAt(localMs: number): number {
  const context = Tone.getContext().rawContext as AudioContext
  const outputDelay = context.outputLatency || context.baseLatency || 0
  const wall = nowMs()
  if (!anchor || wall < anchor.wall || wall - anchor.wall > ANCHOR_MAX_AGE_MS) anchor = { audio: context.currentTime, wall }
  return anchor.audio + (localMs - anchor.wall) / 1000 - outputDelay
}

/** The earliest audio time we can still schedule something at. */
function earliest(): number {
  return (Tone.getContext().rawContext as AudioContext).currentTime + Tone.getContext().lookAhead + MIN_AHEAD_S
}

let transportReady = false

/**
 * Make sure the Transport is running at `bpm`. It is started once and then left running: stopping it would
 * restart its tick count, and a stop followed straight away by a start (which is what changing the tempo
 * does) is not something to depend on. Only the events we scheduled are ever cleared.
 */
function runTransport(bpm: number): void {
  const transport = Tone.getTransport()
  if (!transportReady) {
    transport.PPQ = PPQ
    transportReady = true
  }
  transport.bpm.value = bpm
  if (transport.state !== 'started') transport.start()
}

/** Schedule `callback` at an audio time. Returns its id so it can be cancelled. */
function scheduleAt(audioTime: number, callback: (time: number) => void): number {
  const transport = Tone.getTransport()
  return transport.schedule(callback, `${Math.round(transport.getTicksAtTime(audioTime))}i`)
}

let clickIds: number[] = []
let playbackIds: number[] = []
/** Bumped on every start/stop so a refill that was already queued can tell it is out of date. */
let clickSession = 0
let playbackSession = 0

/** Unlock audio. Browsers only allow it from a tap or key press, so call this from one. */
export async function unlockAudio(): Promise<void> {
  await Tone.start()
}

export const isAudioRunning = (): boolean => Tone.getContext().state === 'running'

/**
 * Tell `onChange` whenever the browser starts or stops the audio engine on its own. An iPad stops it when the screen
 * locks or another app takes over, and only a new tap starts it again: the screen must not keep saying "Sound on".
 * Returns a function that stops listening.
 */
export function watchAudioState(onChange: (running: boolean) => void): () => void {
  const context = Tone.getContext().rawContext as AudioContext
  const handler = () => onChange(isAudioRunning())
  context.addEventListener('statechange', handler)
  return () => context.removeEventListener('statechange', handler)
}

// ---- metronome ------------------------------------------------------------------------------

type ClickVoice = { accent: number; normal: number; wave: 'sine' | 'triangle' | 'square'; decay: number }

const CLICK_VOICES: Record<ClickSound, ClickVoice> = {
  click: { accent: 2400, normal: 1600, wave: 'sine', decay: 0.04 },
  wood: { accent: 1100, normal: 800, wave: 'triangle', decay: 0.07 },
  beep: { accent: 1760, normal: 1175, wave: 'square', decay: 0.09 },
}

/**
 * One small polyphonic synth per click sound. Polyphonic, because a click that is rescheduled (a tempo change, a
 * better clock measurement) can be asked for a moment before the previous one has finished, and a single
 * monophonic voice refuses a start time that is not later than the last one.
 */
const clickers = new Map<ClickSound, Tone.PolySynth>()
function getClicker(sound: ClickSound): Tone.PolySynth {
  let clicker = clickers.get(sound)
  if (!clicker) {
    const voice = CLICK_VOICES[sound]
    clicker = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: voice.wave },
      envelope: { attack: 0.001, decay: voice.decay, sustain: 0, release: 0.01 },
      volume: -6,
    }).toDestination()
    clicker.maxPolyphony = 4
    clickers.set(sound, clicker)
  }
  return clicker
}

function playClick(sound: ClickSound, accent: boolean, time: number) {
  const voice = CLICK_VOICES[sound]
  try {
    getClicker(sound).triggerAttackRelease(accent ? voice.accent : voice.normal, voice.decay, time)
  } catch {
    // A click that cannot be placed (the audio engine refused its time) is skipped: the next beat must still play.
  }
}

type ClickPlan = {
  totalBeats: number
  transport: TransportState
  metronome: MetronomeState
  offset: number
}

/** Place the clicks of one go through the music (the count-in first, on the first), and queue the next go through when looping. */
function scheduleClicks(plan: ClickPlan, iteration: number, session: number) {
  if (session !== clickSession) return
  const { totalBeats, transport, metronome, offset } = plan
  const interval = beatMs(transport.bpm)
  const iterationStart = transport.startAt + iteration * totalBeats * interval
  const audioTimeOfBeat = (beat: number) => audioTimeAt(teacherToLocal(iterationStart + beat * interval, offset))
  const next: number[] = []

  for (const click of clicksOfIteration(transport, metronome, totalBeats, iteration)) {
    const at = audioTimeOfBeat(click.beat)
    if (at < earliest()) continue // already under way: a student who joined mid-song hears the next one
    next.push(scheduleAt(at, (time) => playClick(metronome.click, click.accent, time)))
  }
  if (transport.loop) {
    // Queue the next round a little before this one ends.
    const refillAt = Math.max(audioTimeOfBeat(Math.max(totalBeats - 1, 0)), earliest())
    next.push(scheduleAt(refillAt, () => scheduleClicks(plan, iteration + 1, session)))
  }
  // Keep every id, including the earlier rounds' that have not played yet, so stopping really clears them all.
  clickIds = [...clickIds, ...next]
}

/**
 * Click along with the music: beat k of the music is at `startAt + k beats`, exactly where the notes are placed, and
 * the count-in is the beats just before it. `totalBeats` is how long the music (or the section) runs, so a loop knows
 * where its next go through starts. Does nothing for empty music.
 */
export function startClicks(totalBeats: number, transport: TransportState, metronome: MetronomeState, offset: number): void {
  stopClicks()
  const session = ++clickSession
  if (totalBeats <= 0) return
  runTransport(transport.bpm)
  // Looping: start at the go through we are in now (a student joining in the middle lands in the right round).
  const elapsed = elapsedBeats(transport, localToTeacher(nowMs(), offset))
  const iteration = transport.loop ? Math.max(0, Math.floor(elapsed / totalBeats)) : 0
  scheduleClicks({ totalBeats, transport, metronome, offset }, iteration, session)
}

export function stopClicks(): void {
  clickSession++
  const transport = Tone.getTransport()
  clickIds.forEach((id) => transport.clear(id))
  clickIds = []
}

// ---- the music ------------------------------------------------------------------------------

/**
 * One instrument the music can be played on. All three are built from Tone.js synths (no recordings are downloaded,
 * so there is nothing to load and it works offline): they imitate the instruments, they are not samples of them.
 * Instruments are made the first time they are used, and then kept.
 */
type Instrument = {
  /** Sound `frequency` (Hz) at audio time `time`, for `seconds`. */
  play(frequency: number, seconds: number, time: number): void
  /** Silence whatever is sounding or still ringing, now (Stop). */
  silence(): void
}

/**
 * Piano: a struck string. A bright sawtooth whose filter closes quickly (the hammer's brightness dying away into
 * the mellow body of the note), with an envelope that fades on its own even while the key is held, like a real one.
 */
function makePiano(): Instrument {
  const synth = new Tone.PolySynth(Tone.MonoSynth, {
    oscillator: { type: 'sawtooth' },
    filter: { type: 'lowpass', rolloff: -24, Q: 0.6 },
    filterEnvelope: { attack: 0.002, decay: 0.55, sustain: 0.06, release: 0.5, baseFrequency: 420, octaves: 3.6, exponent: 2 },
    envelope: { attack: 0.004, decay: 2.2, sustain: 0.0, release: 0.35, decayCurve: 'exponential' },
    volume: -12,
  }).toDestination()
  return {
    play: (frequency, seconds, time) => synth.triggerAttackRelease(frequency, seconds, time),
    silence: () => synth.releaseAll(Tone.now()),
  }
}

/**
 * Electric piano: the soft bell-like "tine" of a Rhodes. Two sine waves in a 1:1 frequency-modulation pair, where the
 * modulation fades fast (the "bark" at the start of each note), plus a slow wobble in the volume.
 */
function makeElectricPiano(): Instrument {
  const wobble = new Tone.Tremolo({ frequency: 4.8, depth: 0.28 }).toDestination().start()
  const synth = new Tone.PolySynth(Tone.FMSynth, {
    harmonicity: 1,
    modulationIndex: 3.2,
    oscillator: { type: 'sine' },
    modulation: { type: 'sine' },
    envelope: { attack: 0.004, decay: 1.4, sustain: 0.18, release: 0.45 },
    modulationEnvelope: { attack: 0.002, decay: 0.45, sustain: 0.12, release: 0.3 },
    volume: 2, // a pure sine pair is much quieter than the sawtooth piano or the plucked string at the same setting: levelled by measuring
  }).connect(wobble)
  return {
    play: (frequency, seconds, time) => synth.triggerAttackRelease(frequency, seconds, time),
    silence: () => synth.releaseAll(Tone.now()),
  }
}

/** A plucked string rings on, and one string cannot sound two notes: a few take turns. */
const GUITAR_STRINGS = 4

/**
 * Guitar: a plucked string, by Karplus-Strong synthesis (a burst of noise looping through a short, slightly dulling
 * delay, which is how a real string behaves). The note is damped at its end, like a finger on the string.
 */
function makeGuitar(): Instrument {
  const strings = Array.from({ length: GUITAR_STRINGS }, () =>
    new Tone.PluckSynth({ attackNoise: 1.4, dampening: 3600, resonance: 0.985, release: 0.25, volume: -3 }).toDestination(),
  )
  let next = 0
  return {
    play: (frequency, seconds, time) => {
      const string = strings[next]
      next = (next + 1) % strings.length
      string.triggerAttackRelease(frequency, seconds, time)
    },
    silence: () => strings.forEach((string) => string.triggerRelease(Tone.now())),
  }
}

const INSTRUMENT_MAKERS: Record<Voice, () => Instrument> = { piano: makePiano, guitar: makeGuitar, epiano: makeElectricPiano }
const instruments = new Map<Voice, Instrument>()

function getInstrument(voice: Voice): Instrument {
  let instrument = instruments.get(voice)
  if (!instrument) {
    instrument = INSTRUMENT_MAKERS[voice]()
    instruments.set(voice, instrument)
  }
  return instrument
}

const silenceInstruments = () => instruments.forEach((instrument) => instrument.silence())

/**
 * Let the teacher hear an instrument (a short C–E–G, on this device only), for when they pick it in the settings.
 * Does nothing while audio is locked or the music is playing: the playing music switches instrument by itself.
 */
export function previewVoice(voice: Voice): void {
  if (!isAudioRunning()) return
  const instrument = getInstrument(voice)
  const start = Tone.now() + 0.05
  ;[261.63, 329.63, 392.0].forEach((frequency, i) => instrument.play(frequency, 0.3, start + i * 0.32))
}

type PlaybackPlan = ReturnType<typeof buildPlayback>

function scheduleIteration(
  plan: PlaybackPlan,
  state: TransportState,
  offset: number,
  iteration: number,
  session: number,
) {
  if (session !== playbackSession) return
  const interval = beatMs(state.bpm)
  const beatSeconds = interval / 1000
  const iterationStart = state.startAt + iteration * plan.totalBeats * interval
  const audioTimeOfBeat = (beat: number) => audioTimeAt(teacherToLocal(iterationStart + beat * interval, offset))
  const instrument = getInstrument(state.voice)
  const next: number[] = []

  for (const event of plan.events) {
    if (event.frequency === null) continue // a rest: silent
    const at = audioTimeOfBeat(event.startBeat)
    if (at < earliest()) continue // already under way: a student who joined mid-note hears the next one
    const frequency = event.frequency
    next.push(scheduleAt(at, (time) => instrument.play(frequency, event.durBeats * beatSeconds * (event.legato ? LEGATO_GATE : GATE), time)))
  }

  if (state.loop) {
    // Queue the next round a little before this one ends.
    const refillAt = Math.max(audioTimeOfBeat(Math.max(plan.totalBeats - 1, 0)), earliest())
    next.push(scheduleAt(refillAt, () => scheduleIteration(plan, state, offset, iteration + 1, session)))
  }
  playbackIds = [...playbackIds, ...next]
}

/**
 * Play the music (or just the section the transport names) on the transport's instrument, so that its first beat
 * sounds when the teacher's clock reads `state.startAt`.
 * Knowing when it has ended is the screen's job (it reads the same clock: music/playhead.ts `hasFinished`).
 */
export function startPlayback(notes: readonly Note[], state: TransportState, offset: number): void {
  stopPlayback()
  const session = ++playbackSession
  const plan = buildPlayback(notes, state.section)
  if (plan.totalBeats <= 0) return
  runTransport(state.bpm)
  // Looping: start at the iteration we are in now (a student joining in the middle lands in the right round).
  const teacherNow = localToTeacher(nowMs(), offset)
  const iteration = state.loop ? Math.max(0, Math.floor(elapsedBeats(state, teacherNow) / plan.totalBeats)) : 0
  scheduleIteration(plan, state, offset, iteration, session)
}

export function stopPlayback(): void {
  playbackSession++
  const transport = Tone.getTransport()
  playbackIds.forEach((id) => transport.clear(id))
  playbackIds = []
  silenceInstruments()
}

/** Silence everything (leaving the page). */
export function stopAllAudio(): void {
  stopClicks()
  stopPlayback()
}
