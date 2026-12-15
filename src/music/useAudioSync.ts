import { useEffect, useMemo } from 'react'
import { startClicks, startPlayback, stopAllAudio, stopClicks, stopPlayback, watchAudioState } from '@/music/audio'
import { buildPlayback } from '@/music/playback'
import { useClockOffset, type Role } from '@/music/useClockOffset'
import { useScoreStore } from '@/store/score'

export type { Role }

/**
 * The one place that turns the store into sound, on the teacher's screen and on a student's alike:
 * whenever the transport (or the metronome's settings) changes, the old sound is cleared and the new one is scheduled
 * on the shared beat grid. The music and its clicks come from the same transport, so they cannot drift apart.
 * The teacher's clock is the lesson clock, so the teacher's own offset is 0 and a student's is what they measured.
 * Nothing sounds until audio is unlocked (a tap) and, for a student, until the offset is known.
 */
export function useAudioSync(role: Role): void {
  const audioReady = useScoreStore((s) => s.audioReady)
  const metronome = useScoreStore((s) => s.metronome)
  const transport = useScoreStore((s) => s.transport)
  const notes = useScoreStore((s) => s.score.notes)
  const offset = useClockOffset(role)
  // How long the music (or the marked section) runs, which is what a loop of clicks has to be as long as.
  const totalBeats = useMemo(() => buildPlayback(notes, transport.section).totalBeats, [notes, transport.section])

  // The teacher always hears the music; a student only if the teacher left "students hear playback" on.
  // That includes the clicks: they are part of the playback.
  const audible = role === 'teacher' || transport.sound
  const playing = transport.action === 'play'

  useEffect(() => {
    if (!audioReady || offset === null || !playing || !audible) return
    startPlayback(notes, transport, offset)
    return stopPlayback
  }, [audioReady, offset, transport, notes, audible, playing])

  // Clicks: the count-in always, and a click on every beat of the music while the metronome is on.
  const clicking = metronome.on || transport.countIn > 0
  useEffect(() => {
    if (!audioReady || offset === null || !playing || !audible || !clicking) return
    startClicks(totalBeats, transport, metronome, offset)
    return stopClicks
  }, [audioReady, offset, transport, metronome, totalBeats, audible, playing, clicking])

  // The browser can stop the audio engine by itself (an iPad locking its screen): say so, so "Tap for sound" comes back.
  useEffect(() => watchAudioState((running) => useScoreStore.getState().setAudioReady(running)), [])

  // Leaving the page silences everything.
  useEffect(() => stopAllAudio, [])
}
