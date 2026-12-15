import { isRecord } from '@/music/validate'

/** A connected student, as the teacher's drawer lists them. `preview`: the teacher's own "See student screen" tab, not a student. */
export type Student = { id: string; name: string; device: string; preview: boolean }

export const MAX_NAME_LENGTH = 20
const MAX_DEVICE_LENGTH = 30

/** A first name as typed, tidied: trimmed, inner spaces collapsed, cut to a sensible length. */
export function cleanName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH).trim()
}

/**
 * The students in the room, from what Presence reports (`{ key: [{ name, device, … }] }`).
 * Presence comes from other people's devices, so anything that does not look right is skipped or tidied.
 * A key tracked more than once (a reconnect) counts once, using its latest entry.
 */
export function parseStudents(state: unknown): Student[] {
  if (!isRecord(state)) return []
  const students: Student[] = []
  for (const [id, metas] of Object.entries(state)) {
    if (!Array.isArray(metas) || metas.length === 0) continue
    const latest: unknown = metas[metas.length - 1]
    if (!isRecord(latest)) continue
    const { name, device, preview } = latest
    students.push({
      id,
      name: (typeof name === 'string' ? cleanName(name) : '') || 'Student',
      device: typeof device === 'string' ? device.slice(0, MAX_DEVICE_LENGTH) : 'Device',
      preview: preview === true,
    })
  }
  return students.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
}
