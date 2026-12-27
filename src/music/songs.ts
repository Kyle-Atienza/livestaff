import { STARTER_SONGS } from '@/music/starters'
import { isRecord, MAX_TITLE_LENGTH, parseScore } from '@/music/validate'
import type { Score } from '@/music/types'

/**
 * The teacher's saved songs. They live in the teacher's Supabase account (`lib/songsDb.ts` reads and writes the rows):
 * a student never receives the library, only the song that is open. As with anything that comes off a wire
 * or out of a database, nothing is trusted: a song that is not exactly a valid score is skipped, so one bad row
 * can never take the others down with it.
 *
 * Everything here is a plain function, so it can be tested without a browser or a network.
 */

export type SavedSong = {
  id: string
  /** When it was last saved: ms since 1970 on this device's clock. */
  savedAt: number
  score: Score
}

/** What a song with no title is called. */
export const UNTITLED = 'Untitled song'

/**
 * The starters are listed as saved a long time ago (and in order), so a teacher's own songs, which are newer, stay above them.
 * Saving one of them again makes it the teacher's own, and it moves to the top like any other save.
 */
const STARTERS_SAVED_AT = Date.UTC(2026, 11, 1)
/** The most songs the list shows (the newest). A bound on what a database can hand back. */
export const MAX_SONGS = 200
const MAX_ID_LENGTH = 64

/** The title to save under: what was typed, trimmed, or "Untitled song". */
export const songTitle = (title: string): string => title.trim().slice(0, MAX_TITLE_LENGTH) || UNTITLED

function parseSong(value: unknown): SavedSong | null {
  if (!isRecord(value)) return null
  const { id, savedAt } = value
  if (typeof id !== 'string' || id.length === 0 || id.length > MAX_ID_LENGTH) return null
  if (typeof savedAt !== 'number' || !Number.isFinite(savedAt)) return null
  const score = parseScore(value.score)
  return score === null ? null : { id, savedAt, score }
}

/** What a song is in the `songs` table (the teacher's `user_id` is added by the database, from who is signed in). */
export type SongRow = { id: string; saved_at: number; score: Score }

/** `saved_at` is a whole number in the database (`bigint`), which refuses a fraction; the app's clock (`nowMs`) has one. */
export const songToRow = (song: SavedSong): SongRow => ({ id: song.id, saved_at: Math.round(song.savedAt), score: song.score })

/** A song from a row the database returned, or null if the row is not exactly a song. */
export function songFromRow(row: unknown): SavedSong | null {
  if (!isRecord(row)) return null
  return parseSong({ id: row.id, savedAt: row.saved_at, score: row.score })
}

/** The songs in the rows a query returned, newest first. Anything unreadable gives an empty list, and bad rows are left out. */
export function songsFromRows(rows: unknown): SavedSong[] {
  if (!Array.isArray(rows)) return []
  const seen = new Set<string>()
  const songs: SavedSong[] = []
  for (const row of rows.slice(0, MAX_SONGS)) {
    const song = songFromRow(row)
    if (song === null || seen.has(song.id)) continue
    seen.add(song.id)
    songs.push(song)
  }
  return sortNewestFirst(songs)
}

const sortNewestFirst = (songs: SavedSong[]): SavedSong[] => songs.sort((a, b) => b.savedAt - a.savedAt)

/** The list with this song added, or replacing the one with the same id. Newest first. */
export function upsertSong(songs: readonly SavedSong[], song: SavedSong): SavedSong[] {
  return sortNewestFirst([song, ...songs.filter((existing) => existing.id !== song.id)])
}

export const removeSong = (songs: readonly SavedSong[], id: string): SavedSong[] => songs.filter((song) => song.id !== id)

/** Is this one of the starter songs, as it came (not saved again by the teacher, which makes it theirs)? */
export const isStarterSong = (song: SavedSong): boolean =>
  song.savedAt <= STARTERS_SAVED_AT && STARTER_SONGS.some((starter) => starter.id === song.id)

/** The starter songs, ready to sit in the library. A new teacher's library starts with these (once: see `lib/songsDb.ts`). */
export const starterSongs = (): SavedSong[] =>
  STARTER_SONGS.map((song, index) => ({ id: song.id, savedAt: STARTERS_SAVED_AT - index, score: song.score }))

/** The same music, tempo and title? (Note ids count: they are what a student's screen tracks.) */
export function sameScore(a: Score, b: Score): boolean {
  if (a === b) return true
  if (a.title !== b.title || a.bpm !== b.bpm || a.notes.length !== b.notes.length) return false
  return a.notes.every((note, i) => {
    const other = b.notes[i]
    return note === other ||
      (note.id === other.id && note.rest === other.rest && note.dur === other.dur && note.tied === other.tied && note.slurred === other.slurred && note.label === other.label && (note.rest || note.step === other.step))
  })
}

/**
 * Has the score on screen changed since it was saved? A song that was never saved counts as changed once it has
 * any notes (an empty new song has nothing to lose). A song that was saved but has since been deleted is the same.
 */
export function hasUnsavedChanges(songs: readonly SavedSong[], songId: string | null, score: Score): boolean {
  const saved = songId === null ? undefined : songs.find((song) => song.id === songId)
  return saved === undefined ? score.notes.length > 0 : !sameScore(saved.score, score)
}
