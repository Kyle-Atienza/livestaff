/**
 * A label is a few characters of text written above a note: a finger number, a word, a lyric syllable.
 * It belongs to the note (so it moves with it, is saved with the song and reaches every student with the score),
 * and it is drawn at the note's place in the music, so it sits in the same spot whatever size the screen is.
 */

/** Short on purpose: neighbouring notes are close together, and a label that is wider than the gap is cut off. */
export const MAX_LABEL_LENGTH = 12

/** What a typed label becomes: whitespace and control characters folded into single spaces, trimmed, cut to the limit. Undefined when nothing is left. */
export function tidyLabel(text: string): string | undefined {
  const label = text.replace(/[\p{Cc}\s]+/gu, ' ').trim().slice(0, MAX_LABEL_LENGTH).trim()
  return label === '' ? undefined : label
}
