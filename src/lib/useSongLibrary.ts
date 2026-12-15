import { useCallback, useEffect, useState } from 'react'
import { useAccount, type Account } from '@/lib/account'
import { fetchLibrary, removeLegacyLocalSongs } from '@/lib/songsDb'
import { supabase } from '@/lib/supabase'
import { useScoreStore } from '@/store/score'

/**
 * Keeps the store's song list in step with who is signed in: the teacher's songs are fetched when they sign in
 * (and again on "Try again"), and emptied when they sign out or someone else signs in. Mount it once, on the teacher screen.
 * Returns who is signed in (undefined while that is being checked) and a way to try the fetch again.
 */
export function useSongLibrary(): { account: Account | null | undefined; reload: () => void } {
  const account = useAccount()
  const accountId = account === undefined ? undefined : (account?.id ?? null)
  const [attempt, setAttempt] = useState(0)
  const reload = useCallback(() => setAttempt((n) => n + 1), [])

  // Songs used to live in this browser: that copy is dropped, once, as the screen opens.
  useEffect(removeLegacyLocalSongs, [])

  useEffect(() => {
    const { setLibrary, setSongsStatus, clearLibrary } = useScoreStore.getState()
    if (!supabase) return setSongsStatus('unconfigured')
    if (accountId === undefined) return setSongsStatus('loading')
    if (accountId === null) return clearLibrary()

    let active = true
    setSongsStatus('loading')
    fetchLibrary().then(
      (songs) => active && setLibrary(songs),
      () => active && setSongsStatus('error'),
    )
    return () => {
      active = false
    }
  }, [accountId, attempt])

  return { account, reload }
}
