import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Check, ExternalLink, Send, Users } from 'lucide-react'
import { toast } from 'sonner'
import { LivePill } from '@/components/LivePill'
import { SettingsSheet } from '@/components/SettingsSheet'
import { SongsSheet } from '@/components/SongsSheet'
import { StatusBar } from '@/components/StatusBar'
import { Toolbar } from '@/components/Toolbar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useSongLibrary } from '@/lib/useSongLibrary'
import { countChanges } from '@/music/changes'
import { keyToCommand, repeats, runCommand } from '@/music/keyboard'
import { playFromStart, toggleMetronome, togglePlay } from '@/music/lessonActions'
import { ScoreView } from '@/music/ScoreView'
import { rangeIds } from '@/music/selection'
import { hasUnsavedChanges } from '@/music/songs'
import { useAudioSync } from '@/music/useAudioSync'
import { usePulse } from '@/music/usePulse'
import { loadOrCreateRoomCode, tabStorage } from '@/realtime/roomCode'
import { useTeacherRoom } from '@/realtime/useRoom'
import { useScoreStore } from '@/store/score'

/**
 * Teacher editor: toolbar, note input, click-to-place, shortcuts, undo/redo, multi-select, and the class settings.
 * It owns a room: every edit, the metronome and Play are shared with the students who join with the room code,
 * and the sound is scheduled here from the same shared clock the students use.
 */
export default function TeacherPage() {
  const { title, notes } = useScoreStore((s) => s.score)
  const anchorId = useScoreStore((s) => s.anchorId)
  const selectedId = useScoreStore((s) => s.selectedId)
  const inputMode = useScoreStore((s) => s.inputMode)
  const entryRest = useScoreStore((s) => s.entryRest)
  const entryDur = useScoreStore((s) => s.entryDur)
  const liveEdits = useScoreStore((s) => s.liveEdits)
  const section = useScoreStore((s) => s.display.section)
  const highlights = useScoreStore((s) => s.display.highlights)
  const unsaved = useScoreStore((s) => hasUnsavedChanges(s.songs, s.songId, s.score))
  const pending = useScoreStore((s) => countChanges(s.published.notes, s.score.notes))
  const studentCount = useScoreStore((s) => s.students.filter((student) => !student.preview).length)
  const { placeAt, select, selectRange, sendChanges } = useScoreStore.getState()

  useAudioSync('teacher')
  const { account, reload } = useSongLibrary()
  const { beat, playingId } = usePulse('teacher')

  // A new room per browser tab, kept across reloads so the class does not lose the code.
  const [roomCode] = useState(() => loadOrCreateRoomCode(tabStorage()))
  const roomStatus = useTeacherRoom(roomCode)
  const selectedIds = useMemo(() => rangeIds(notes, anchorId, selectedId), [notes, anchorId, selectedId])
  const entry = useMemo(() => (inputMode ? { rest: entryRest, dur: entryDur } : null), [inputMode, entryRest, entryDur])

  const [settingsOpen, setSettingsOpen] = useState(false)
  const [songsOpen, setSongsOpen] = useState(false)

  // Shortcuts only work while the score area has focus, so give it focus right away.
  const scoreRef = useRef<HTMLDivElement>(null)
  useEffect(() => scoreRef.current?.focus(), [])

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const command = keyToCommand(e)
    if (!command) return
    e.preventDefault() // Space and the arrows would scroll the page; Backspace could navigate back
    if (e.repeat && !repeats(command)) return
    runCommand(command, togglePlay)
  }

  const handleSend = () => {
    sendChanges()
    toast.success(pending === 1 ? 'Sent 1 change to students' : `Sent ${pending} changes to students`, {
      position: 'bottom-center', // the header is up there: keep its buttons uncovered
    })
  }

  return (
    <div className="flex min-h-svh flex-col gap-3 bg-background p-4 sm:p-6">
      <header className="mx-auto flex w-full max-w-5xl flex-wrap items-center gap-3">
        <h1 className="text-2xl font-extrabold">LiveStaff</h1>
        <span className="truncate text-muted-foreground">{title}</span>
        {unsaved && (
          <Badge variant="outline" className="text-muted-foreground">
            Unsaved
          </Badge>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <LivePill status={roomStatus} />
          <Badge variant="outline" className="h-7 gap-1.5 px-3 text-sm" aria-label={`${studentCount} connected`}>
            <Users aria-hidden />
            <span data-testid="student-count" className="font-extrabold">
              {studentCount}
            </span>
            <span className="text-muted-foreground">{studentCount === 1 ? 'student' : 'students'}</span>
          </Badge>
          <Badge variant="outline" className="h-7 gap-1.5 px-3 text-sm" aria-label={`Room code ${roomCode}`}>
            <span className="text-muted-foreground">Room</span>
            <span className="font-extrabold tracking-wider">{roomCode}</span>
          </Badge>
          {!liveEdits && (
            <Button
              size="sm"
              variant={pending > 0 ? 'default' : 'outline'}
              disabled={pending === 0}
              onClick={handleSend}
              className="gap-1.5"
            >
              {pending > 0 ? <Send /> : <Check />}
              {pending === 0 ? 'All sent' : pending === 1 ? 'Send 1 change' : `Send ${pending} changes`}
            </Button>
          )}
          <Button asChild variant="outline" size="sm">
            <a href={`/room/${roomCode}?preview=1`} target="_blank" rel="noreferrer">
              See student screen
              <ExternalLink />
            </a>
          </Button>
        </div>
      </header>

      {roomStatus === 'unconfigured' && (
        <p className="mx-auto w-full max-w-5xl rounded-xl bg-playing-soft px-4 py-2 text-sm ring-1 ring-playing/30">
          <strong>Students can't see your score yet.</strong> Add <code>VITE_SUPABASE_URL</code> and{' '}
          <code>VITE_SUPABASE_ANON_KEY</code> to <code>.env.local</code>, then restart <code>npm run dev</code>. Editing
          works in the meantime.
        </p>
      )}

      <Toolbar
        onPlay={playFromStart}
        onToggleMetronome={toggleMetronome}
        onOpenSongs={() => setSongsOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onFocusScore={() => scoreRef.current?.focus()}
      />

      <main
        ref={scoreRef}
        tabIndex={0}
        aria-label="Score"
        onKeyDown={handleKeyDown}
        className="mx-auto w-full max-w-5xl flex-1 rounded-xl bg-card p-6 text-card-foreground shadow-sm ring-1 ring-border outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
      >
        <h2 className="mb-4 text-center text-xl font-extrabold">{title}</h2>
        <ScoreView
          notes={notes}
          playingId={playingId}
          selectedIds={selectedIds}
          role="teacher"
          section={section}
          highlights={highlights}
          entry={entry}
          onPlace={placeAt}
          onSelect={select}
          onSelectRange={selectRange}
        />
      </main>

      <StatusBar />

      <SongsSheet
        open={songsOpen}
        onOpenChange={setSongsOpen}
        onClosed={() => scoreRef.current?.focus()}
        account={account}
        onReload={reload}
      />

      <SettingsSheet
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        roomCode={roomCode}
        activeBeat={beat?.inBar ?? null}
        onClosed={() => scoreRef.current?.focus()}
      />
    </div>
  )
}
