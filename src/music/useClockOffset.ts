import { useScoreStore } from '@/store/score'

export type Role = 'teacher' | 'student'

/**
 * How far this screen's clock is from the lesson clock (the teacher's), in ms: 0 for the teacher, whose clock it is,
 * and for a student what they measured. Null until a student has a measurement: nothing timed can be shown or heard before.
 */
export function useClockOffset(role: Role): number | null {
  const clockOffset = useScoreStore((s) => s.clockOffset)
  return role === 'teacher' ? 0 : clockOffset
}
