import { describe, expect, it } from 'vitest'
import { bestOffset, localToTeacher, nowMs, sampleOffset, sampleRoundTrip, teacherToLocal, type PingSample } from '@/realtime/clock'

/** A student whose clock reads `behind` ms less than the teacher's, with these one-way delays. */
function exchange(sentAt: number, behind: number, there: number, back: number): PingSample {
  const t0 = sentAt // student clock
  const t1 = sentAt + there + behind // teacher clock when it answers
  const t2 = sentAt + there + back // student clock when the answer arrives
  return { t0, t1, t2 }
}

describe('clock offset', () => {
  it('is exact when the trip is the same both ways', () => {
    expect(sampleOffset(exchange(1000, 5000, 40, 40))).toBeCloseTo(5000)
    expect(sampleOffset(exchange(1000, -2500, 10, 10))).toBeCloseTo(-2500)
    expect(sampleOffset(exchange(1000, 0, 25, 25))).toBeCloseTo(0)
  })

  it('is off by at most half the lopsidedness when the trip is uneven', () => {
    const error = sampleOffset(exchange(1000, 5000, 80, 20)) - 5000
    expect(Math.abs(error)).toBeLessThanOrEqual((80 - 20) / 2)
  })

  it('measures the round trip', () => {
    expect(sampleRoundTrip(exchange(1000, 123, 30, 50))).toBe(80)
  })

  it('trusts the fastest exchange, because a quick round trip leaves the least room for error', () => {
    const samples = [exchange(1000, 5000, 200, 20), exchange(2000, 5000, 15, 15), exchange(3000, 5000, 90, 40)]
    expect(bestOffset(samples)).toBeCloseTo(5000)
  })

  it('has no answer without samples, and ignores a sample from a clock that went backwards', () => {
    expect(bestOffset([])).toBeNull()
    expect(bestOffset([{ t0: 100, t1: 100, t2: 50 }])).toBeNull()
    expect(bestOffset([{ t0: 100, t1: 100, t2: 50 }, exchange(1000, 70, 10, 10)])).toBeCloseTo(70)
  })

  it('converts between the two clocks both ways', () => {
    expect(teacherToLocal(10_000, 4000)).toBe(6000)
    expect(localToTeacher(6000, 4000)).toBe(10_000)
    expect(localToTeacher(teacherToLocal(12_345, -777), -777)).toBe(12_345)
  })

  it('reads a believable epoch time and never goes backwards', () => {
    const a = nowMs()
    const b = nowMs()
    expect(a).toBeGreaterThan(1.6e12)
    expect(b).toBeGreaterThanOrEqual(a)
  })
})
