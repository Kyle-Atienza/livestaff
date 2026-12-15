import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'

/** The signed-in teacher. Only teachers have accounts: students just type a room code. */
export type Account = { id: string; email: string }

export type AuthResult = { ok: true; notice?: string } | { ok: false; message: string }

const NO_SUPABASE: AuthResult = { ok: false, message: 'Supabase is not set up yet (see .env.local).' }

/** The teacher's email and password, trimmed of the spaces a paste brings. The password is left exactly as typed. */
const cleanEmail = (email: string): string => email.trim()

export async function signIn(email: string, password: string): Promise<AuthResult> {
  if (!supabase) return NO_SUPABASE
  const { error } = await supabase.auth.signInWithPassword({ email: cleanEmail(email), password })
  return error ? { ok: false, message: error.message } : { ok: true }
}

/** Make an account. When the project asks for the email to be confirmed first, nobody is signed in yet: say so. */
export async function signUp(email: string, password: string): Promise<AuthResult> {
  if (!supabase) return NO_SUPABASE
  const { data, error } = await supabase.auth.signUp({ email: cleanEmail(email), password })
  if (error) return { ok: false, message: error.message }
  return data.session ? { ok: true } : { ok: true, notice: 'Check your email to confirm your account, then sign in.' }
}

/** Sign out of this device only (the teacher's other devices stay signed in). */
export async function signOut(): Promise<void> {
  await supabase?.auth.signOut({ scope: 'local' })
}

const accountOf = (session: Session | null): Account | null =>
  session?.user ? { id: session.user.id, email: session.user.email ?? '' } : null

/** Who is signed in: undefined while that is being checked, null when nobody is. Follows signing in and out in any tab. */
export function useAccount(): Account | null | undefined {
  const [account, setAccount] = useState<Account | null | undefined>(supabase ? undefined : null)

  useEffect(() => {
    const client = supabase
    if (!client) return
    let active = true
    // A refreshed token is a new session for the same person: keep the same object so nothing reloads.
    const apply = (session: Session | null) => {
      if (!active) return
      const next = accountOf(session)
      setAccount((prev) => (prev && next && prev.id === next.id && prev.email === next.email ? prev : next))
    }
    void client.auth.getSession().then(({ data }) => apply(data.session))
    // Only set state in here: calling Supabase from this callback can deadlock the client.
    const { data } = client.auth.onAuthStateChange((_event, session) => apply(session))
    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [])

  return account
}
