/**
 * Keeping several devices on the same beat without a server.
 *
 * Every device has its own clock, often seconds apart. The teacher's clock is the lesson's clock:
 * the teacher sends "start at <teacher time>" and each student works out what that is on their own clock.
 * To do that a student asks the teacher for the time a few times (like NTP) and keeps the offset from the
 * answer that came back fastest, because a quick round trip is the most likely to have been even both ways.
 */

/**
 * Milliseconds since 1970, from the monotonic clock rather than `Date.now()`, so a device correcting its
 * clock mid-lesson cannot make the beat jump.
 */
export const nowMs = (): number => performance.timeOrigin + performance.now()

/**
 * How far ahead of "now" the teacher sets a start, so the message can reach everyone first. A device has to receive
 * the message, then place its first sound at least ~120 ms from now (Tone.js looks that far ahead). Measured
 * on one machine through Supabase, messages took 90-225 ms to arrive: at 300 ms about one Play in five lost its first
 * click or note on the student's screen. 500 ms leaves room for a slower Wi-Fi as well.
 */
export const LEAD_MS = 500

/** One ping/pong exchange. t0: student sent · t1: teacher's clock when it answered · t2: student got the answer. */
export type PingSample = { t0: number; t1: number; t2: number }

/** Teacher clock minus student clock, assuming the trip there and back took equally long. */
export const sampleOffset = ({ t0, t1, t2 }: PingSample): number => t1 - (t0 + t2) / 2

export const sampleRoundTrip = ({ t0, t2 }: PingSample): number => t2 - t0

/** The best estimate from the samples so far: the one with the shortest round trip. Null when there are none. */
export function bestOffset(samples: readonly PingSample[]): number | null {
  let best: PingSample | null = null
  for (const sample of samples) {
    if (sampleRoundTrip(sample) < 0) continue // the clock went backwards: ignore
    if (best === null || sampleRoundTrip(sample) < sampleRoundTrip(best)) best = sample
  }
  return best === null ? null : sampleOffset(best)
}

/** A time on the teacher's clock, as it reads on this device's clock. */
export const teacherToLocal = (teacherMs: number, offset: number): number => teacherMs - offset

/** This device's clock reading, as it reads on the teacher's clock. */
export const localToTeacher = (localMs: number, offset: number): number => localMs + offset
