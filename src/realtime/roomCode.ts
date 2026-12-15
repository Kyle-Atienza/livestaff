/**
 * The 4-digit code students type to join. Codes start at 1000 so there is never a leading zero to forget.
 * The teacher keeps their code for the life of the browser tab, so reloading the page does not strand the class.
 */

const STORAGE_KEY = 'livestaff.roomCode'

export const isRoomCode = (value: string | undefined): value is string => value !== undefined && /^\d{4}$/.test(value)

const randomUint32 = () => crypto.getRandomValues(new Uint32Array(1))[0]

export function newRoomCode(random: () => number = randomUint32): string {
  return String(1000 + (random() % 9000))
}

type Store = Pick<Storage, 'getItem' | 'setItem'>

/** This tab's storage, or undefined where the browser blocks it (merely reading `sessionStorage` can throw). */
export function tabStorage(): Store | undefined {
  try {
    return globalThis.sessionStorage
  } catch {
    return undefined
  }
}

/** The tab's saved code, or a new one (saved for next time). Storage can be blocked (private mode), and that is fine. */
export function loadOrCreateRoomCode(storage: Store | undefined, random?: () => number): string {
  try {
    const saved = storage?.getItem(STORAGE_KEY) ?? undefined
    if (isRoomCode(saved)) return saved
  } catch {
    // unreadable storage: fall through and make a fresh code
  }
  const code = newRoomCode(random)
  try {
    storage?.setItem(STORAGE_KEY, code)
  } catch {
    // not saved: the code just won't survive a reload
  }
  return code
}
