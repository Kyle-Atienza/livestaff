/**
 * Blue instead of the default grey when a toggle is on. A tooltip around a button also writes a
 * `data-state` attribute onto it, which clobbers the toggle's own `data-state="on"`, so style by ARIA
 * state instead: aria-pressed for a lone toggle, aria-checked for items in a single-choice group.
 */
export const ON =
  'aria-pressed:bg-primary-soft aria-pressed:text-primary aria-checked:bg-primary-soft aria-checked:text-primary'
