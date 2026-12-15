import { useRef, useState, type FormEvent } from 'react'
import { LogIn, UserPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { signIn, signUp, type AuthResult } from '@/lib/account'

/** The shortest password the form asks for (the project may ask for more: its own message is shown). */
const MIN_PASSWORD = 8

/** Sign in, or make an account, with email and password. Signing in changes who is signed in; the screen follows. */
export function AccountForm() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<AuthResult | null>(null)
  const form = useRef<HTMLFormElement>(null)

  const run = async (action: typeof signIn) => {
    setBusy(true)
    setResult(null)
    try {
      setResult(await action(email, password))
    } catch {
      setResult({ ok: false, message: "Couldn't reach Supabase. Check your connection and try again." })
    } finally {
      setBusy(false)
    }
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    void run(signIn)
  }

  return (
    <form ref={form} onSubmit={submit} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="account-email" className="text-sm font-semibold">
          Email
        </Label>
        <Input
          id="account-email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="account-password" className="text-sm font-semibold">
          Password
        </Label>
        <Input
          id="account-password"
          type="password"
          autoComplete="current-password"
          required
          minLength={MIN_PASSWORD}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy} className="gap-1.5">
          <LogIn />
          Sign in
        </Button>
        <Button type="button" variant="outline" disabled={busy} onClick={() => form.current?.reportValidity() && void run(signUp)} className="gap-1.5">
          <UserPlus />
          Create account
        </Button>
      </div>
      {result && (
        <p role={result.ok ? 'status' : 'alert'} className={result.ok ? 'text-sm text-muted-foreground' : 'text-sm text-destructive'}>
          {result.ok ? result.notice : result.message}
        </p>
      )}
    </form>
  )
}
