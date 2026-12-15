import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { deviceLabel } from '@/realtime/device'
import { joinAsStudent, joinAsTeacher, type ConnectionStatus } from '@/realtime/room'
import { useScoreStore } from '@/store/score'

/** `unconfigured`: no Supabase keys in `.env.local`, so there is nothing to connect to. */
export type RoomStatus = ConnectionStatus | 'unconfigured'

/**
 * Join one tick late, and cancel if we were unmounted first. React StrictMode (and hot reload) mounts,
 * unmounts and mounts again straight away; the client reuses a channel that is still closing, so the
 * short-lived first mount must never really connect.
 */
function joinSoon(join: () => () => void): () => void {
  let leave: (() => void) | undefined
  const timer = setTimeout(() => {
    leave = join()
  }, 0)
  return () => {
    clearTimeout(timer)
    leave?.()
  }
}

/** A better clock reading only replaces the current one when it differs by more than this (ms): re-planning the beats for 1 ms is not worth a hiccup. */
const OFFSET_TOLERANCE_MS = 2

/** Teacher: broadcast the lesson (score, display switches, metronome, playing) to room `code`, and list who joins. */
export function useTeacherRoom(code: string): RoomStatus {
  const [status, setStatus] = useState<ConnectionStatus>('connecting')

  useEffect(() => {
    const client = supabase
    if (!client) return
    return joinSoon(() =>
      joinAsTeacher(client, code, {
        getState: () => {
          const { published, display, metronome, transport } = useScoreStore.getState()
          return { published, display, metronome, transport }
        },
        onChange: (listener) =>
          useScoreStore.subscribe((state, previous) => {
            if (
              state.published !== previous.published ||
              state.display !== previous.display ||
              state.metronome !== previous.metronome ||
              state.transport !== previous.transport
            ) {
              listener()
            }
          }),
        onStatus: setStatus,
        onStudents: (students) => useScoreStore.getState().setStudents(students),
      }),
    )
  }, [code])

  return supabase ? status : 'unconfigured'
}

/** The teacher just changed this note. `n` counts changes, so the same note changed twice still counts as news. */
export type NoteChange = { noteId: string; n: number }

type StudentRoom = {
  status: RoomStatus
  /** True once the first score has arrived. */
  hasScore: boolean
  lastChange: NoteChange | null
}

/**
 * Student: follow the teacher in room `code` (read-only: everything that arrives goes into the store, nothing is sent
 * except "I'm here" and the clock pings). `preview` is the teacher looking at their own student screen.
 */
export function useStudentRoom(code: string, name: string, preview = false): StudentRoom {
  const [status, setStatus] = useState<ConnectionStatus>('connecting')
  const [hasScore, setHasScore] = useState(false)
  const [lastChange, setLastChange] = useState<NoteChange | null>(null)

  useEffect(() => {
    const client = supabase
    if (!client) return
    return joinSoon(() => {
      const store = useScoreStore.getState()
      // A new visit starts with no idea what the teacher's clock says: wait for the first answer.
      store.setClockOffset(null)
      return joinAsStudent(client, code, {
        name,
        device: deviceLabel(navigator.userAgent, navigator.maxTouchPoints),
        preview,
        onStatus: setStatus,
        onScore: ({ score, changedNoteId }) => {
          useScoreStore.getState().receiveScore(score)
          setHasScore(true)
          if (changedNoteId !== undefined) setLastChange((previous) => ({ noteId: changedNoteId, n: (previous?.n ?? 0) + 1 }))
        },
        onDisplay: (display) => useScoreStore.getState().receiveDisplay(display),
        onMetronome: (metronome) => useScoreStore.getState().receiveMetronome(metronome),
        onTransport: (transport) => useScoreStore.getState().receiveTransport(transport),
        onOffset: (offset) => {
          const { clockOffset, setClockOffset } = useScoreStore.getState()
          if (clockOffset === null || Math.abs(offset - clockOffset) > OFFSET_TOLERANCE_MS) setClockOffset(offset)
        },
      })
    })
  }, [code, name, preview])

  return { status: supabase ? status : 'unconfigured', hasScore, lastChange }
}
