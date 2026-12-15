import { createClient } from '@supabase/supabase-js'

/**
 * The Supabase client. Realtime (Broadcast + Presence) needs no account; a teacher signs in with email + password
 * (`lib/account.ts`) so their saved songs (`lib/songsDb.ts`) are theirs. Students never sign in.
 * It is null until the two env vars are set in `.env.local` (then restart `npm run dev`),
 * so the editor still works offline and the pages can say what is missing.
 */
const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const supabase =
  url && anonKey
    ? createClient(url, anonKey, {
        // The teacher stays signed in across reloads. Email + password only: nothing comes back in the page address.
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
      })
    : null
