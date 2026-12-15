import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createThrottle } from '@/realtime/throttle'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('createThrottle', () => {
  it('runs the first call at once', () => {
    const fn = vi.fn()
    createThrottle(fn, 100).call()
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('folds a burst into one more run at the end of the window', () => {
    const fn = vi.fn()
    const throttle = createThrottle(fn, 100)
    throttle.call()
    for (let i = 0; i < 10; i++) {
      vi.advanceTimersByTime(5)
      throttle.call()
    }
    expect(fn).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(100)
    expect(fn).toHaveBeenCalledTimes(2)
    vi.advanceTimersByTime(1000)
    expect(fn).toHaveBeenCalledTimes(2) // nothing left over
  })

  it('keeps sending about every window while changes keep coming (a held key)', () => {
    const fn = vi.fn()
    const throttle = createThrottle(fn, 100)
    for (let t = 0; t < 1000; t += 30) {
      throttle.call()
      vi.advanceTimersByTime(30)
    }
    expect(fn.mock.calls.length).toBeGreaterThanOrEqual(9)
    expect(fn.mock.calls.length).toBeLessThanOrEqual(12)
  })

  it('goes back to running at once after a quiet spell', () => {
    const fn = vi.fn()
    const throttle = createThrottle(fn, 100)
    throttle.call()
    vi.advanceTimersByTime(500)
    throttle.call()
    expect(fn).toHaveBeenCalledTimes(2)
  })

  it('cancel drops the waiting run', () => {
    const fn = vi.fn()
    const throttle = createThrottle(fn, 100)
    throttle.call()
    throttle.call()
    throttle.cancel()
    vi.advanceTimersByTime(1000)
    expect(fn).toHaveBeenCalledTimes(1)
  })
})
