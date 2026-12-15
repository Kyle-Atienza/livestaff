import { useCallback, useState } from 'react'
import { DEFAULT_SIZE, canStep, parseSize, stepSize } from '@/music/size'

/** Remembered on this device (not just this tab): a child who needs bigger notation needs it every lesson. */
const STORAGE_KEY = 'livestaff.studentSize'

function load(): number {
  try {
    return parseSize(globalThis.localStorage?.getItem(STORAGE_KEY) ?? null)
  } catch {
    return DEFAULT_SIZE // storage blocked: just start at 100%
  }
}

function save(size: number) {
  try {
    if (size === DEFAULT_SIZE) globalThis.localStorage?.removeItem(STORAGE_KEY)
    else globalThis.localStorage?.setItem(STORAGE_KEY, String(size))
  } catch {
    // not remembered: it still applies until the page is closed
  }
}

/** The student's notation size, with buttons to make it bigger, smaller, or put it back to 100%. */
export function useStudentSize() {
  const [size, setSize] = useState(load)

  const change = useCallback((next: (current: number) => number) => {
    setSize((current) => {
      const value = next(current)
      save(value)
      return value
    })
  }, [])

  return {
    size,
    canShrink: canStep(size, -1),
    canGrow: canStep(size, 1),
    shrink: useCallback(() => change((current) => stepSize(current, -1)), [change]),
    grow: useCallback(() => change((current) => stepSize(current, 1)), [change]),
    reset: useCallback(() => change(() => DEFAULT_SIZE), [change]),
    isDefault: size === DEFAULT_SIZE,
  }
}
