import { cleanName } from '@/realtime/presence'
import { isRoomCode } from '@/realtime/roomCode'

/** What a student types into the room code box: digits only, at most 4 (so pasting "1234 " or "12-34" still works). */
export const sanitizeCodeInput = (raw: string): string => raw.replace(/\D/g, '').slice(0, 4)

export type JoinCheck =
  | { ok: true; code: string; name: string }
  | { ok: false; field: 'code' | 'name'; message: string }

/** Is the join form filled in? Says which box is wrong, in words a child can follow. */
export function checkJoin(rawCode: string, rawName: string): JoinCheck {
  const code = sanitizeCodeInput(rawCode)
  if (!isRoomCode(code)) return { ok: false, field: 'code', message: 'The room code is 4 numbers. Ask your teacher for it.' }
  const name = cleanName(rawName)
  if (name === '') return { ok: false, field: 'name', message: 'Please type your first name.' }
  return { ok: true, code, name }
}
