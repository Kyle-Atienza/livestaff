/**
 * Runs `fn` right away, then at most once per `ms` after that. Calls that arrive inside the window
 * are folded into one run at its end, so the last change is never lost.
 *
 * Why not a plain debounce: holding ↑ repeats ~30 times a second, and a debounce would send nothing until the
 * key was released. This way students follow along roughly every `ms`, and one edit still goes out instantly.
 */
export function createThrottle(fn: () => void, ms: number) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let pending = false

  const openWindow = () => {
    timer = setTimeout(() => {
      timer = undefined
      if (pending) {
        pending = false
        fn()
        openWindow()
      }
    }, ms)
  }

  return {
    call() {
      if (timer === undefined) {
        fn()
        openWindow()
      } else {
        pending = true
      }
    },
    /** Drop anything still waiting (when leaving the room). */
    cancel() {
      if (timer !== undefined) clearTimeout(timer)
      timer = undefined
      pending = false
    },
  }
}
