import { stepFromName } from '@/music/pitch'
import { maryHadALittleLamb } from '@/music/seed'
import { isDuration } from '@/music/duration'
import type { Note, Score } from '@/music/types'

/**
 * The starter songs: ten short nursery rhymes a new teacher finds in the library (added to an account's library once: see `fetchLibrary` in lib/songsDb.ts).
 * Each is the plain tune, one line of melody, in C major.
 *
 * The score model is 4/4 only, with whole, half, quarter and eighth notes, no dotted notes, no sharps or flats,
 * and nothing below A3. So the rhythms are simplified (a tune in 6/8 or 3/4 is not here, and neither is
 * one that dips below A3, like Frère Jacques), and the teacher can reshape any of them in the editor.
 *
 * A tune is written as text: `name:beats`, bars separated by `|` (the bars are only for reading; a test checks that each
 * one adds up to 4 beats). `R:1` is a quarter rest.
 */

export type StarterTune = {
  /** Short and stable: it makes the song's id (`starter-<slug>`) and its notes' ids (`<slug>-1`, `<slug>-2`…). */
  slug: string
  title: string
  bpm: number
  tune: string
}

export const STARTER_TUNES: readonly StarterTune[] = [
  {
    slug: 'twinkle',
    title: 'Twinkle, Twinkle, Little Star',
    bpm: 100,
    tune: `
      C4:1 C4:1 G4:1 G4:1 | A4:1 A4:1 G4:2 | F4:1 F4:1 E4:1 E4:1 | D4:1 D4:1 C4:2 |
      G4:1 G4:1 F4:1 F4:1 | E4:1 E4:1 D4:2 | G4:1 G4:1 F4:1 F4:1 | E4:1 E4:1 D4:2 |
      C4:1 C4:1 G4:1 G4:1 | A4:1 A4:1 G4:2 | F4:1 F4:1 E4:1 E4:1 | D4:1 D4:1 C4:2`,
  },
  // "Mary Had a Little Lamb" is the app's own seed score (below), so it is not written out twice.
  {
    slug: 'hot-cross-buns',
    title: 'Hot Cross Buns',
    bpm: 100,
    tune: `
      E4:1 D4:1 C4:2 | E4:1 D4:1 C4:2 |
      C4:0.5 C4:0.5 C4:0.5 C4:0.5 D4:0.5 D4:0.5 D4:0.5 D4:0.5 | E4:1 D4:1 C4:2`,
  },
  {
    slug: 'old-macdonald',
    title: 'Old MacDonald Had a Farm',
    bpm: 110,
    tune: `
      C4:1 C4:1 C4:1 G4:1 | A4:1 A4:1 G4:2 | E4:1 E4:1 D4:1 D4:1 | C4:4 |
      G4:1 C4:1 C4:1 C4:1 | G4:1 A4:0.5 A4:0.5 G4:2 | E4:1 E4:1 D4:1 D4:1 | C4:4`,
  },
  {
    slug: 'baa-baa',
    title: 'Baa, Baa, Black Sheep',
    bpm: 100,
    tune: `
      C4:1 C4:1 G4:1 G4:1 | A4:1 A4:1 A4:0.5 A4:0.5 G4:1 | F4:1 F4:1 E4:1 E4:1 | D4:1 D4:1 C4:2`,
  },
  {
    slug: 'itsy-bitsy',
    title: 'Itsy Bitsy Spider',
    bpm: 100,
    tune: `
      C4:0.5 C4:0.5 C4:0.5 D4:0.5 E4:1 E4:1 | E4:1 D4:0.5 C4:0.5 D4:0.5 E4:0.5 C4:1 |
      E4:1 E4:0.5 F4:0.5 G4:1 G4:1 | F4:1 E4:0.5 F4:0.5 G4:1 E4:1 |
      A4:1 A4:0.5 A4:0.5 G4:1 G4:1 | F4:1 F4:0.5 F4:0.5 G4:1 E4:1 |
      G4:0.5 C4:0.5 C4:0.5 C4:0.5 D4:0.5 E4:1 E4:0.5 | E4:1 D4:0.5 C4:0.5 D4:0.5 E4:0.5 C4:1`,
  },
  {
    slug: 'london-bridge',
    title: 'London Bridge Is Falling Down',
    bpm: 100,
    tune: `
      G4:1 A4:1 G4:1 F4:1 | E4:1 F4:1 G4:2 | D4:1 E4:1 F4:2 | E4:1 F4:1 G4:2 |
      G4:1 A4:1 G4:1 F4:1 | E4:1 F4:1 G4:2 | D4:1 G4:1 E4:1 C4:1`,
  },
  {
    slug: 'rain-rain',
    title: 'Rain, Rain, Go Away',
    bpm: 90,
    tune: `
      G4:1 E4:1 G4:0.5 G4:0.5 E4:1 |
      G4:1 G4:0.5 E4:0.5 A4:0.5 G4:0.5 G4:0.5 E4:0.5 |
      F4:1 F4:0.5 D4:0.5 D4:0.5 F4:0.5 F4:0.5 D4:0.5 |
      G4:0.5 F4:0.5 E4:0.5 D4:0.5 E4:0.5 C4:0.5 C4:1`,
  },
  {
    slug: 'au-clair',
    title: 'Au Clair de la Lune',
    bpm: 80,
    tune: `
      C4:1 C4:1 C4:1 D4:1 | E4:2 D4:2 | C4:1 E4:1 D4:1 D4:1 | C4:4`,
  },
  {
    slug: 'lightly-row',
    title: 'Lightly Row',
    bpm: 90,
    tune: `
      G4:1 E4:1 E4:2 | F4:1 D4:1 D4:2 | C4:1 D4:1 E4:1 F4:1 | G4:1 G4:1 G4:2 |
      G4:1 E4:1 E4:2 | F4:1 D4:1 D4:2 | C4:1 E4:1 G4:1 G4:1 | C4:4`,
  },
]


/** The bars of a tune's text, each as its list of `name:beats` words. */
export const barsOfTune = (tune: string): string[][] =>
  tune
    .split('|')
    .map((bar) => bar.trim().split(/\s+/).filter(Boolean))
    .filter((bar) => bar.length > 0)

/** The notes of a tune's text. A word that is not a pitch (or rest) with a length throws: these are fixed texts, so a typo shows up in the tests. */
export function notesOfTune(slug: string, tune: string): Note[] {
  return barsOfTune(tune)
    .flat()
    .map((word, index) => {
      const [name, beats] = word.split(':')
      const dur = Number(beats)
      if (!isDuration(dur)) throw new Error(`${slug}: "${word}" has no valid length`)
      const id = `${slug}-${index + 1}`
      if (name === 'R') return { id, rest: true, step: 0, dur }
      const step = stepFromName(name)
      if (step === null) throw new Error(`${slug}: "${word}" is not a pitch in range`)
      return { id, rest: false, step, dur }
    })
}

export type StarterSong = { id: string; score: Score }

const song = ({ slug, title, bpm, tune }: StarterTune): StarterSong => ({
  id: `starter-${slug}`,
  score: { title, timeSignature: [4, 4], bpm, notes: notesOfTune(slug, tune) },
})

/** The ten starter songs, in the order they are listed. */
export const STARTER_SONGS: readonly StarterSong[] = [
  song(STARTER_TUNES[0]),
  { id: 'starter-mary', score: maryHadALittleLamb },
  ...STARTER_TUNES.slice(1).map(song),
]
