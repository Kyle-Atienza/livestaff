import { useState, type ReactNode } from 'react'
import { Copy, FilePlus, LogOut, Save, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { AccountForm } from '@/components/AccountForm'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { signOut, type Account } from '@/lib/account'
import { hasUnsavedChanges, isStarterSong, songTitle, type SavedSong } from '@/music/songs'
import { MAX_TITLE_LENGTH } from '@/music/validate'
import { layoutScore } from '@/music/layout'
import { nowMs } from '@/realtime/clock'
import { useScoreStore, type SongsStatus } from '@/store/score'

/** What the teacher is being asked to confirm before it happens. */
type Confirm = { kind: 'new' } | { kind: 'open'; song: SavedSong } | { kind: 'delete'; song: SavedSong }

const TOAST = { position: 'bottom-center' } as const
const SAVE_FAILED = "Couldn't reach your song library. Nothing was saved."
const DELETE_FAILED = "Couldn't delete that song. Check your connection and try again."

/** Why Save is off, when the songs are not ready. */
const NOT_READY: Record<Exclude<SongsStatus, 'ready'>, string> = {
  unconfigured: 'Songs cannot be saved until Supabase is set up (see Account).',
  'signed-out': 'Sign in below to save songs.',
  loading: 'Loading your songs…',
  error: "Your songs couldn't be loaded, so nothing can be saved yet.",
}

/** "Mar 4, 3:45 PM" */
const formatSaved = (ms: number): string =>
  new Date(ms).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

/** Bars of music in a saved song (the empty bar kept for writing is not counted). */
const barCount = (song: SavedSong): number => Math.ceil(layoutScore(song.score.notes).totalBeats / 4)

function Question({ children, confirm, confirmLabel, onConfirm, onCancel }: {
  children: ReactNode
  confirm: 'default' | 'destructive'
  confirmLabel: string
  onConfirm: () => void
  onCancel: () => void
}) {
  return (
    <div role="alertdialog" aria-label="Please confirm" className="flex flex-col gap-2 rounded-lg bg-playing-soft p-3 text-sm ring-1 ring-playing/30">
      <p>{children}</p>
      <div className="flex gap-2">
        <Button size="sm" variant={confirm} onClick={onConfirm}>
          {confirmLabel}
        </Button>
        <Button size="sm" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  )
}

type SongsSheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The sheet gave focus back: send it to the score so the shortcuts work again. */
  onClosed: () => void
  /** Who is signed in (undefined while that is being checked), and a way to fetch their songs again after a failure. */
  account: Account | null | undefined
  onReload: () => void
}

/** The teacher's saved songs: save the one on screen, open another, start a new one, rename, delete. Left-hand drawer. */
export function SongsSheet({ open, onOpenChange, onClosed, account, onReload }: SongsSheetProps) {
  const title = useScoreStore((s) => s.score.title)
  const songs = useScoreStore((s) => s.songs)
  const songId = useScoreStore((s) => s.songId)
  const status = useScoreStore((s) => s.songsStatus)
  const unsaved = useScoreStore((s) => hasUnsavedChanges(s.songs, s.songId, s.score))
  const { setTitle, saveSong, openSong, newSong, deleteSong } = useScoreStore.getState()
  const [confirm, setConfirm] = useState<Confirm | null>(null)
  // While a save is on its way the sheet will not start another, nor swap the song on screen for a different one.
  const [saving, setSaving] = useState(false)

  const ready = status === 'ready'
  const isSaved = songId !== null && songs.some((song) => song.id === songId)
  const close = () => {
    setConfirm(null)
    onOpenChange(false)
  }

  const save = async (asCopy: boolean) => {
    setSaving(true)
    try {
      if (await saveSong(nowMs(), asCopy)) toast.success(`Saved “${songTitle(useScoreStore.getState().score.title)}”`, TOAST)
      else toast.error(SAVE_FAILED, TOAST)
    } finally {
      setSaving(false)
    }
  }

  const doOpen = (song: SavedSong) => {
    openSong(song.id)
    close()
  }
  const doNew = () => {
    newSong()
    close()
  }

  // Opening a song (or starting a new one) replaces what is on screen: ask first if that would throw work away.
  const requestOpen = (song: SavedSong) => (unsaved ? setConfirm({ kind: 'open', song }) : doOpen(song))
  const requestNew = () => (unsaved ? setConfirm({ kind: 'new' }) : doNew())

  const remove = async (song: SavedSong) => {
    setConfirm(null)
    if (!(await deleteSong(song.id))) toast.error(DELETE_FAILED, TOAST)
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) setConfirm(null)
        onOpenChange(next)
      }}
    >
      <SheetContent
        side="left"
        className="gap-5 overflow-y-auto pb-6"
        // Not into the title box: it would open with the whole title selected, ready to be typed over by accident.
        onOpenAutoFocus={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => {
          event.preventDefault() // not back to the button: back to the score
          onClosed()
        }}
      >
        <SheetHeader>
          <SheetTitle className="text-lg font-extrabold">Songs</SheetTitle>
          <SheetDescription>Saved in your account, so they follow you to any device. Students only ever see the song you have open.</SheetDescription>
        </SheetHeader>

        <section className="flex flex-col gap-3 px-4">
          <h3 className="text-sm font-extrabold tracking-wide text-muted-foreground uppercase">This song</h3>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="song-title" className="text-sm font-semibold">
              Title
            </Label>
            <Input
              id="song-title"
              value={title}
              maxLength={MAX_TITLE_LENGTH}
              placeholder="Untitled song"
              onChange={(e) => setTitle(e.target.value)}
            />
            <p role="status" className="text-xs text-muted-foreground">
              {status !== 'ready' ? NOT_READY[status] : unsaved ? (isSaved ? 'Changes not saved yet.' : 'Not saved yet.') : 'Saved.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => void save(false)} disabled={!ready || saving || (!unsaved && isSaved)} className="gap-1.5">
              <Save />
              Save
            </Button>
            {isSaved && (
              <Button variant="outline" onClick={() => void save(true)} disabled={!ready || saving} className="gap-1.5">
                <Copy />
                Save a copy
              </Button>
            )}
            <Button variant="outline" onClick={requestNew} disabled={saving} className="gap-1.5">
              <FilePlus />
              New song
            </Button>
          </div>
          {confirm?.kind === 'new' && (
            <Question
              confirm="default"
              confirmLabel="Start a new song"
              onConfirm={doNew}
              onCancel={() => setConfirm(null)}
            >
              What is on screen has changes that are not saved. A new song replaces it.
            </Question>
          )}
        </section>

        <Separator />

        <section className="flex flex-col gap-3 px-4">
          <h3 className="text-sm font-extrabold tracking-wide text-muted-foreground uppercase">Account</h3>
          {status === 'unconfigured' ? (
            <p className="text-sm text-muted-foreground">
              Songs are kept in Supabase. Add <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> to{' '}
              <code>.env.local</code>, then restart <code>npm run dev</code>.
            </p>
          ) : account === undefined ? (
            <p className="text-sm text-muted-foreground">Checking your account…</p>
          ) : account === null ? (
            <AccountForm />
          ) : (
            <div className="flex items-center gap-2">
              <p className="min-w-0 flex-1 truncate text-sm">
                Signed in as <strong>{account.email}</strong>
              </p>
              <Button size="sm" variant="outline" onClick={() => void signOut()} className="gap-1.5">
                <LogOut />
                Sign out
              </Button>
            </div>
          )}
        </section>

        {account && (
          <>
            <Separator />
            <section className="flex flex-col gap-3 px-4">
              <h3 className="text-sm font-extrabold tracking-wide text-muted-foreground uppercase">My songs</h3>
              {status === 'loading' ? (
                <p className="text-sm text-muted-foreground">Loading your songs…</p>
              ) : status === 'error' ? (
                <div className="flex flex-col items-start gap-2">
                  <p className="text-sm text-muted-foreground">Couldn't load your songs. Check your connection.</p>
                  <Button size="sm" variant="outline" onClick={onReload}>
                    Try again
                  </Button>
                </div>
              ) : songs.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nothing saved yet. Press Save to keep this song.</p>
              ) : (
                <ul className="flex flex-col gap-2" aria-label="Saved songs">
                  {songs.map((song) => {
                    const current = song.id === songId
                    const asking = confirm !== null && confirm.kind !== 'new' && confirm.song.id === song.id ? confirm : null
                    return (
                      <li key={song.id} data-song={song.id} className="flex flex-col gap-2 rounded-lg bg-primary-soft px-3 py-2">
                        <div className="flex items-center gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-semibold">{song.score.title}</p>
                            <p className="text-xs text-muted-foreground">
                              {barCount(song)} {barCount(song) === 1 ? 'bar' : 'bars'} · {isStarterSong(song) ? 'Starter song' : formatSaved(song.savedAt)}
                            </p>
                          </div>
                          {current ? (
                            <Badge variant="outline">Open</Badge>
                          ) : (
                            <Button size="sm" variant="outline" disabled={saving} onClick={() => requestOpen(song)} aria-label={`Open ${song.score.title}`}>
                              Open
                            </Button>
                          )}
                          <Button
                            size="icon-sm"
                            variant="ghost"
                            aria-label={`Delete ${song.score.title}`}
                            onClick={() => setConfirm({ kind: 'delete', song })}
                          >
                            <Trash2 />
                          </Button>
                        </div>
                        {asking?.kind === 'open' && (
                          <Question
                            confirm="default"
                            confirmLabel="Open anyway"
                            onConfirm={() => doOpen(song)}
                            onCancel={() => setConfirm(null)}
                          >
                            What is on screen has changes that are not saved. Opening this song replaces it.
                          </Question>
                        )}
                        {asking?.kind === 'delete' && (
                          <Question
                            confirm="destructive"
                            confirmLabel="Delete"
                            onConfirm={() => void remove(song)}
                            onCancel={() => setConfirm(null)}
                          >
                            Delete “{song.score.title}” from your songs? This cannot be undone.
                          </Question>
                        )}
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}
