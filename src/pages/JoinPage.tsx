import { useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { enableSound } from '@/music/lessonActions'
import { checkJoin, sanitizeCodeInput } from '@/realtime/join'
import { NAME_STORAGE_KEY } from '@/realtime/studentName'
import { tabStorage } from '@/realtime/roomCode'

/**
 * `/join`: a student types the room code and their first name. Tapping "Join lesson" is also the tap that lets
 * the browser play sound, so by the time the lesson opens, the metronome and the music can already be heard.
 */
export default function JoinPage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [code, setCode] = useState(() => sanitizeCodeInput(params.get('code') ?? ''))
  const [name, setName] = useState(() => {
    try {
      return tabStorage()?.getItem(NAME_STORAGE_KEY) ?? ''
    } catch {
      return ''
    }
  })
  const [problem, setProblem] = useState<{ field: 'code' | 'name'; message: string } | null>(null)

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const check = checkJoin(code, name)
    if (!check.ok) {
      setProblem(check)
      return
    }
    void enableSound() // inside the tap, or the browser would say no
    try {
      tabStorage()?.setItem(NAME_STORAGE_KEY, check.name)
    } catch {
      // not remembered: the lesson page just calls them "Student"
    }
    void navigate(`/room/${check.code}`)
  }

  return (
    <div className="flex min-h-svh items-center justify-center bg-student p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle className="text-3xl font-extrabold">LiveStaff</CardTitle>
          <CardDescription className="text-base">Join your piano lesson.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
            <div className="flex flex-col gap-2">
              <Label htmlFor="room-code" className="text-base font-bold">
                Room code
              </Label>
              <Input
                id="room-code"
                inputMode="numeric"
                autoComplete="off"
                placeholder="4 numbers"
                value={code}
                onChange={(event) => setCode(sanitizeCodeInput(event.target.value))}
                aria-invalid={problem?.field === 'code'}
                aria-describedby={problem?.field === 'code' ? 'join-problem' : undefined}
                className="h-12 text-center text-2xl font-extrabold tracking-[0.4em]"
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="first-name" className="text-base font-bold">
                Your first name
              </Label>
              <Input
                id="first-name"
                autoComplete="given-name"
                maxLength={40}
                value={name}
                onChange={(event) => setName(event.target.value)}
                aria-invalid={problem?.field === 'name'}
                aria-describedby={problem?.field === 'name' ? 'join-problem' : undefined}
                className="h-12 text-lg"
              />
            </div>
            <p id="join-problem" role="alert" className="min-h-5 text-sm font-semibold text-destructive">
              {problem?.message}
            </p>
            <Button type="submit" size="lg" className="h-12 text-base font-extrabold">
              Join lesson
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
