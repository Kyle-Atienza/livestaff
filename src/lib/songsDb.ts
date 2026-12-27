import { supabase } from '@/lib/supabase'
import { MAX_SONGS, songToRow, songsFromRows, starterSongs, type SavedSong } from '@/music/songs'

/**
 * The teacher's saved songs, in the `songs` table (see supabase/migrations). Row Level Security hands each signed-in
 * teacher only their own rows, so none of these calls name a teacher except to write: the database checks it.
 * Nothing here throws except `fetchLibrary` (the screen shows a retry); the others say yes or no.
 */

/** The signed-in teacher's id, or null (nobody is signed in, or there is no Supabase). */
async function currentUserId(): Promise<string | null> {
  if (!supabase) return null
  const { data } = await supabase.auth.getSession()
  return data.session?.user.id ?? null
}

/**
 * The teacher's songs, newest first. The first time a teacher is ever here, the ten starter songs are added first:
 * once only (the `teacher_settings` row remembers), so a starter that is deleted stays deleted. Adding them is safe to
 * repeat (a second tab doing it at the same moment finds them there already).
 */
export async function fetchLibrary(): Promise<SavedSong[]> {
  const client = supabase
  const userId = await currentUserId()
  if (!client || !userId) throw new Error('Not signed in')

  const settings = await client.from('teacher_settings').select('starters_seeded').maybeSingle()
  if (settings.error) throw settings.error
  if (!settings.data?.starters_seeded) {
    const rows = starterSongs().map((song) => ({ ...songToRow(song), user_id: userId }))
    const seeded = await client.from('songs').upsert(rows, { onConflict: 'user_id,id', ignoreDuplicates: true })
    if (seeded.error) throw seeded.error
    const flagged = await client.from('teacher_settings').upsert({ user_id: userId, starters_seeded: true }, { onConflict: 'user_id' })
    if (flagged.error) throw flagged.error
  }

  const { data, error } = await client
    .from('songs')
    .select('id, saved_at, score')
    .order('saved_at', { ascending: false })
    .limit(MAX_SONGS)
  if (error) throw error
  return songsFromRows(data)
}

/** Save a song (a new one, or the same id again to replace it). False if it could not be stored. */
export async function saveSongRow(song: SavedSong): Promise<boolean> {
  const userId = await currentUserId()
  if (!supabase || !userId) return false
  try {
    const { error } = await supabase.from('songs').upsert({ ...songToRow(song), user_id: userId }, { onConflict: 'user_id,id' })
    if (error) console.error('Saving the song failed:', error)
    return !error
  } catch {
    return false
  }
}

/** Delete a saved song. False if it could not be (the row stays). */
export async function deleteSongRow(id: string): Promise<boolean> {
  const userId = await currentUserId()
  if (!supabase || !userId) return false
  try {
    const { error } = await supabase.from('songs').delete().eq('user_id', userId).eq('id', id)
    if (error) console.error('Deleting the song failed:', error)
    return !error
  } catch {
    return false
  }
}

/**
 * Songs used to be kept in this browser's own storage. They live in the teacher's account now, and nothing reads the old
 * copy, so it is removed (a stale second library would only confuse). Harmless to run every time.
 */
export function removeLegacyLocalSongs(): void {
  try {
    globalThis.localStorage?.removeItem('livestaff.songs')
    globalThis.localStorage?.removeItem('livestaff.songs.starters')
  } catch {
    // Storage is blocked: there is nothing to remove.
  }
}
