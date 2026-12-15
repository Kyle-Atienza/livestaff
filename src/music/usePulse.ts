import { useEffect, useMemo, useState } from 'react'
import { clickAt, type Beat } from '@/music/metronome'
import { buildPlayback } from '@/music/playback'
import { hasFinished, noteIdAt, playheadAt } from '@/music/playhead'
import { useClockOffset, type Role } from '@/music/useClockOffset'
import { localToTeacher, nowMs } from '@/realtime/clock'
import { useScoreStore } from '@/store/score'

export type Pulse = {
  /** The click sounding now: a count-in click, or a beat of the music with the metronome on (null when there is none). */
  beat: Beat | null
  /** The note sounding now (null when nothing is playing). */
  playingId: string | null
}

const IDLE: Pulse = { beat: null, playingId: null }

const samePulse = (a: Pulse, b: Pulse) =>
  a.playingId === b.playingId && a.beat?.index === b.beat?.index && a.beat?.countIn === b.beat?.countIn

/**
 * What the screen shows "right now": which beat dot is lit and which note is orange. It reads the same shared
 * clock as the sound does, once per animation frame, so the picture follows the music without any messages per beat.
 * (It works before a student has tapped for sound: they can see the beat even if they cannot hear it yet.)
 * It also flips a finished, non-looping Play back to stopped.
 */
export function usePulse(role: Role): Pulse {
  const metronome = useScoreStore((s) => s.metronome)
  const transport = useScoreStore((s) => s.transport)
  const notes = useScoreStore((s) => s.score.notes)
  const offset = useClockOffset(role)
  const plan = useMemo(() => buildPlayback(notes, transport.section), [notes, transport.section])
  const [pulse, setPulse] = useState<Pulse>(IDLE)

  useEffect(() => {
    if (offset === null) return
    let frame = 0
    const tick = () => {
      const teacherNow = localToTeacher(nowMs(), offset)
      const head = playheadAt(transport, plan.totalBeats, teacherNow)
      const next: Pulse = {
        beat: clickAt(transport, metronome, plan.totalBeats, teacherNow),
        playingId: head ? noteIdAt(plan, head.beat) : null,
      }
      setPulse((previous) => (samePulse(previous, next) ? previous : next))
      if (hasFinished(transport, plan.totalBeats, teacherNow)) useScoreStore.getState().stopPlaying()
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [offset, metronome, transport, plan])

  return offset === null ? IDLE : pulse
}
