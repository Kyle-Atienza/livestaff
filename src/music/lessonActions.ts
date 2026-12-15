import { isAudioRunning, previewVoice, unlockAudio } from '@/music/audio'
import type { Voice } from '@/music/voice'
import { nowMs } from '@/realtime/clock'
import { useScoreStore } from '@/store/score'

/**
 * What the teacher's buttons and keys do, in one place: Play, the metronome. Each one is also a tap or key press,
 * which is what lets the browser start sound, so each one unlocks audio first (the call must happen inside the
 * gesture, which is why it comes first and is not awaited).
 */

/** Unlock sound, and remember that it worked. Call it straight from a tap or key press handler. */
export function enableSound(): Promise<void> {
  return unlockAudio()
    .then(() => useScoreStore.getState().setAudioReady(isAudioRunning()))
    .catch(() => undefined) // the browser said no: the "Tap for sound" button stays
}

/** Play / Stop for everyone (Space). */
export function togglePlay(): void {
  void enableSound()
  const store = useScoreStore.getState()
  if (store.transport.action === 'play') store.stopPlaying()
  else store.play(nowMs())
}

/** The Play button: start for everyone from the beginning (of the marked section, if there is one), even if it is already playing. */
export function playFromStart(): void {
  void enableSound()
  useScoreStore.getState().play(nowMs())
}

/**
 * Pick the instrument for everyone. Picking is a tap, so it also unlocks sound here, and the teacher hears a few
 * notes on it (while the music is playing it simply carries on in the new instrument, so no preview is needed).
 */
export function chooseVoice(voice: Voice): void {
  const unlocked = enableSound()
  useScoreStore.getState().setVoice(voice)
  void unlocked.then(() => {
    if (useScoreStore.getState().transport.action !== 'play') previewVoice(voice)
  })
}

/** Click along with the music, for everyone, or stop clicking. The metronome only ever sounds while the music plays. */
export function toggleMetronome(): void {
  void enableSound()
  useScoreStore.getState().toggleMetronome()
}

/** The tempo, from the slider or the − / + buttons. */
export function changeTempo(bpm: number): void {
  useScoreStore.getState().setBpm(bpm)
}
