/**
 * The instrument the music is played on. Only the name travels over the room's channel (inside `transport`):
 * every device makes the sound itself, so a tablet across the room plays the same instrument as the teacher.
 * music/audio.ts turns each name into a Tone.js instrument.
 */

export const VOICES = ['piano', 'guitar', 'epiano'] as const
export type Voice = (typeof VOICES)[number]

export const DEFAULT_VOICE: Voice = 'piano'

export const VOICE_LABEL: Record<Voice, string> = {
  piano: 'Piano',
  guitar: 'Guitar',
  epiano: 'Electric piano',
}

export const isVoice = (value: unknown): value is Voice => VOICES.some((voice) => voice === value)
