import type { HighlightColor } from '@/music/highlights'

/**
 * Whole class names, so Tailwind finds them. The band behind the notes is the colour at under half strength
 * (the staff lines and noteheads are drawn on top and must stay easy to read); a swatch shows the colour whole.
 */
export const HIGHLIGHT_BAND: Record<HighlightColor, string> = {
  yellow: 'bg-highlight-yellow/45',
  green: 'bg-highlight-green/45',
  pink: 'bg-highlight-pink/45',
  purple: 'bg-highlight-purple/45',
}

export const HIGHLIGHT_SWATCH: Record<HighlightColor, string> = {
  yellow: 'bg-highlight-yellow',
  green: 'bg-highlight-green',
  pink: 'bg-highlight-pink',
  purple: 'bg-highlight-purple',
}
