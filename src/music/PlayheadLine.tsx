import { useEffect, useMemo, useRef } from 'react'
import { PLAYHEAD_HEIGHT, PLAYHEAD_TOP, SYSTEM_GAP, locateBeat, systemHeight } from '@/music/geometry'
import type { System } from '@/music/layout'
import { buildPlayback } from '@/music/playback'
import { playheadAt } from '@/music/playhead'
import { useClockOffset, type Role } from '@/music/useClockOffset'
import type { Note } from '@/music/types'
import { localToTeacher, nowMs } from '@/realtime/clock'
import { useScoreStore } from '@/store/score'

type PlayheadLineProps = {
  role: Role
  notes: readonly Note[]
  systems: readonly System[]
  /** Width of one staff line, in the same units the staff is drawn in. */
  width: number
  showNames: boolean
}

/**
 * The line that sweeps across the staff while the music plays. It reads the same shared clock the sound does
 * (the transport's start time, and this device's offset from the teacher's clock), so the teacher's line and every
 * student's line are on the same beat without a single message while it moves.
 *
 * It is moved straight on its element once per animation frame, not through React state: re-rendering the whole
 * score sixty times a second would make a tablet stutter. It must sit inside the (relative) box that holds the lines.
 */
export function PlayheadLine({ role, notes, systems, width, showNames }: PlayheadLineProps) {
  const offset = useClockOffset(role)
  const transport = useScoreStore((s) => s.transport)
  const plan = useMemo(() => buildPlayback(notes, transport.section), [notes, transport.section])
  const ref = useRef<HTMLDivElement>(null)
  const rowHeight = systemHeight(showNames) + SYSTEM_GAP

  useEffect(() => {
    const line = ref.current
    if (!line || offset === null || transport.action !== 'play') return
    let frame = 0
    const tick = () => {
      const head = playheadAt(transport, plan.totalBeats, localToTeacher(nowMs(), offset))
      const spot = head === null ? null : locateBeat(systems, width, plan.offsetBeat + head.beat)
      if (spot === null) {
        line.style.visibility = 'hidden' // before the start (the lead-in), or past the end
      } else {
        line.style.transform = `translate(${spot.x}px, ${spot.systemIndex * rowHeight + PLAYHEAD_TOP}px)`
        line.style.visibility = 'visible'
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(frame)
      line.style.visibility = 'hidden'
    }
  }, [offset, transport, plan, systems, width, rowHeight])

  return (
    <div
      ref={ref}
      aria-hidden
      data-playhead
      className="pointer-events-none invisible absolute top-0 left-0 z-10 -ml-px w-[3px] rounded-full bg-playing will-change-transform"
      style={{ height: PLAYHEAD_HEIGHT }}
    />
  )
}
