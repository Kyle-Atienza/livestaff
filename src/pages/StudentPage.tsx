import { useEffect, useRef, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { Volume2 } from 'lucide-react'
import { toast } from 'sonner'
import { LivePill } from '@/components/LivePill'
import { MetronomeDots } from '@/components/MetronomeDots'
import { SizeControl } from '@/components/SizeControl'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { enableSound } from '@/music/lessonActions'
import { ScoreView } from '@/music/ScoreView'
import { useAudioSync } from '@/music/useAudioSync'
import { useStudentSize } from '@/music/useStudentSize'
import { usePulse } from '@/music/usePulse'
import { isRoomCode, tabStorage } from '@/realtime/roomCode'
import { NAME_STORAGE_KEY, resolveStudentName } from '@/realtime/studentName'
import { useStudentRoom, type NoteChange, type RoomStatus } from '@/realtime/useRoom'
import { useScoreStore } from '@/store/score'

/** How long the "New!" badge stays next to a note the teacher changed. */
const NEW_BADGE_MS = 8000

/** Why there is no music on screen yet, in words a child can follow. */
function waitingMessage(status: RoomStatus): string {
  switch (status) {
    case 'unconfigured':
      return 'This app is not connected to a lesson yet. Ask your teacher to finish setting it up.'
    case 'offline':
      return 'The connection dropped. Trying to get back to your lesson…'
    case 'connecting':
      return 'Joining your lesson…'
    case 'live':
      return 'Waiting for your teacher to start…'
  }
}

/** The note to flag as "New!": the one the teacher just changed, for a few seconds. Also tells the student with a toast. */
function useNewNote(lastChange: NoteChange | null): string | null {
  const [expired, setExpired] = useState<NoteChange | null>(null)

  useEffect(() => {
    if (lastChange === null) return
    toast('Your teacher changed a note', { id: 'note-changed', duration: 4000 })
    const timer = setTimeout(() => setExpired(lastChange), NEW_BADGE_MS)
    return () => clearTimeout(timer)
  }, [lastChange])

  return lastChange !== null && lastChange !== expired ? lastChange.noteId : null
}

/** Tell the student when the connection drops and when it comes back. (Not at the very first connect.) */
function useConnectionToasts(status: RoomStatus) {
  const wasLive = useRef(false)
  const lost = useRef(false)

  useEffect(() => {
    if (status === 'live') {
      if (lost.current) toast.success('Back in your lesson!', { id: 'connection' })
      wasLive.current = true
      lost.current = false
    } else if (status === 'offline' && wasLive.current && !lost.current) {
      lost.current = true
      toast.error('Connection lost. Trying to get back…', { id: 'connection', duration: Infinity })
    }
  }, [status])
}

/** The lesson itself: read-only, it only ever shows (and plays) what the teacher sends. */
function Lesson({ code, name, preview }: { code: string; name: string; preview: boolean }) {
  const { status, hasScore, lastChange } = useStudentRoom(code, name, preview)
  useAudioSync('student')
  const { beat, playingId } = usePulse('student')
  const { title, notes } = useScoreStore((s) => s.score)
  const display = useScoreStore((s) => s.display)
  const metronome = useScoreStore((s) => s.metronome)
  const audioReady = useScoreStore((s) => s.audioReady)
  const newNoteId = useNewNote(lastChange)
  const size = useStudentSize()
  useConnectionToasts(status)

  return (
    <div className="flex min-h-svh flex-col gap-4 bg-student p-4 sm:p-6">
      <header className="mx-auto flex w-full max-w-5xl flex-wrap items-center gap-3">
        <h1 className="text-2xl font-extrabold">LiveStaff</h1>
        <LivePill status={status} />
        {preview && <Badge variant="outline">Preview</Badge>}
        <div className="ml-auto flex flex-wrap items-center justify-end gap-3">
          <SizeControl
            size={size.size}
            canShrink={size.canShrink}
            canGrow={size.canGrow}
            onShrink={size.shrink}
            onGrow={size.grow}
            onReset={size.reset}
          />
          {audioReady ? (
            <Badge variant="secondary" className="h-9 gap-1.5 px-3 text-sm">
              <Volume2 aria-hidden />
              Sound on
            </Badge>
          ) : (
            <Button onClick={() => void enableSound()} className="h-12 gap-2 px-5 text-base font-extrabold">
              <Volume2 />
              Tap for sound
            </Button>
          )}
          <span className="text-sm font-semibold text-muted-foreground">Room {code}</span>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 rounded-2xl bg-card p-3 text-card-foreground shadow-sm ring-1 ring-border sm:p-6">
        {hasScore ? (
          <>
            <h2 className="mb-4 text-center text-3xl font-extrabold">{title}</h2>
            <ScoreView
              notes={notes}
              playingId={playingId}
              role="student"
              section={display.section}
              highlights={display.highlights}
              enlarge
              size={size.size}
              showNames={display.showNoteNames}
              newNoteId={newNoteId}
              follow={display.followMusic}
            />
          </>
        ) : (
          <p className="py-24 text-center text-xl font-bold text-muted-foreground">{waitingMessage(status)}</p>
        )}
      </main>

      {beat !== null && (
        <footer className="sticky bottom-4 z-10 mx-auto flex w-full max-w-5xl flex-col items-center gap-2 rounded-2xl bg-card px-6 py-4 shadow-md ring-1 ring-border">
          <p
            role="status"
            data-count-in={beat?.countIn ? '' : undefined}
            className="min-h-7 text-xl font-extrabold text-muted-foreground"
          >
            {beat?.countIn ? 'Get ready…' : ''}
          </p>
          <MetronomeDots beatsPerBar={metronome.beatsPerBar} active={beat?.inBar ?? null} size="lg" />
        </footer>
      )}
    </div>
  )
}

/** `/room/:code` */
export default function StudentPage() {
  const { code } = useParams()
  const [params] = useSearchParams()
  const preview = params.get('preview') === '1'
  const [name] = useState(() => {
    if (preview) return 'Preview'
    let remembered: string | null = null
    try {
      remembered = tabStorage()?.getItem(NAME_STORAGE_KEY) ?? null
    } catch {
      // blocked storage: they are simply "Student"
    }
    return resolveStudentName(params.get('name'), remembered)
  })

  if (!isRoomCode(code)) {
    return (
      <div className="flex min-h-svh flex-col items-center justify-center gap-2 bg-student p-6 text-center">
        <h1 className="text-2xl font-extrabold">LiveStaff</h1>
        <p className="text-lg font-semibold text-muted-foreground">That room code does not look right. Room codes have 4 digits.</p>
      </div>
    )
  }
  return <Lesson code={code} name={name} preview={preview} />
}
