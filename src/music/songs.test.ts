import { describe, expect, it } from 'vitest'
import { maryHadALittleLamb } from '@/music/seed'
import {
  MAX_SONGS,
  UNTITLED,
  hasUnsavedChanges,
  isStarterSong,
  removeSong,
  sameScore,
  songFromRow,
  songTitle,
  songToRow,
  songsFromRows,
  starterSongs,
  upsertSong,
  type SavedSong,
} from '@/music/songs'
import type { Score } from '@/music/types'

const mary = maryHadALittleLamb
const song = (id: string, savedAt: number, score: Score = mary): SavedSong => ({ id, savedAt, score })

/** What the database hands back for a saved song. */
const row = (id: string, savedAt: number, score: Score = mary) => songToRow(song(id, savedAt, score))

describe('songs as database rows', () => {
  it('round-trips a song', () => {
    expect(songFromRow(songToRow(song('a', 100)))).toEqual(song('a', 100))
  })

  it('a row is just the id, the time and the score (the database adds whose it is)', () => {
    expect(Object.keys(songToRow(song('a', 100))).sort()).toEqual(['id', 'saved_at', 'score'])
    expect(songToRow(song('a', 100))).toMatchObject({ id: 'a', saved_at: 100, score: mary })
  })

  it('stores the time as a whole number: the clock has fractions and the database column does not take them', () => {
    expect(songToRow(song('a', 1798379819681.424)).saved_at).toBe(1798379819681)
  })

  it('reads the rows of a list newest first', () => {
    const back = songsFromRows([row('a', 100), row('b', 300, { ...mary, title: 'Other' }), row('c', 200)])
    expect(back.map((s) => s.id)).toEqual(['b', 'c', 'a'])
    expect(back[0].score.title).toBe('Other')
    expect(back[1].score.notes).toEqual(mary.notes)
  })

  it('reads an empty list from nothing or from something that is not a list', () => {
    expect(songsFromRows(null)).toEqual([])
    expect(songsFromRows(undefined)).toEqual([])
    expect(songsFromRows('rows')).toEqual([])
    expect(songsFromRows({})).toEqual([])
    expect(songsFromRows([])).toEqual([])
  })

  it('skips a bad row without losing the good ones', () => {
    const rows = [
      row('good', 5),
      { id: 'no-score', saved_at: 1 },
      { id: 'bad-score', saved_at: 1, score: { title: 'x' } },
      { id: '', saved_at: 1, score: mary },
      { id: 'no-time', score: mary },
      { id: 'text-time', saved_at: '1', score: mary },
      { id: 'x'.repeat(65), saved_at: 1, score: mary },
      null,
      'text',
      row('good', 9), // a repeated id
    ]
    expect(songsFromRows(rows).map((s) => s.id)).toEqual(['good'])
    expect(songFromRow(null)).toBeNull()
  })

  it('only keeps the fields it knows, rebuilt from the score', () => {
    const [read] = songsFromRows([{ ...row('a', 1), user_id: 'someone', evil: true, score: { ...mary, extra: 1 } }])
    expect(read).toEqual(song('a', 1))
  })

  it('never reads more than MAX_SONGS', () => {
    const many = Array.from({ length: MAX_SONGS + 20 }, (_, i) => row(`s${i}`, i))
    expect(songsFromRows(many)).toHaveLength(MAX_SONGS)
  })
})

describe('the list', () => {
  it('adds a song, and puts the newest first', () => {
    const list = upsertSong([song('a', 100)], song('b', 200))
    expect(list.map((s) => s.id)).toEqual(['b', 'a'])
  })

  it('replaces a song with the same id instead of adding another', () => {
    const list = upsertSong([song('a', 100), song('b', 200)], song('a', 300, { ...mary, title: 'Renamed' }))
    expect(list.map((s) => s.id)).toEqual(['a', 'b'])
    expect(list[0].score.title).toBe('Renamed')
  })

  it('does not change the list it was given', () => {
    const before = [song('a', 100)]
    upsertSong(before, song('b', 200))
    removeSong(before, 'a')
    expect(before.map((s) => s.id)).toEqual(['a'])
  })

  it('removes a song, and ignores an id that is not there', () => {
    expect(removeSong([song('a', 1), song('b', 2)], 'a').map((s) => s.id)).toEqual(['b'])
    expect(removeSong([song('a', 1)], 'zzz')).toHaveLength(1)
  })
})

describe('songTitle', () => {
  it('trims, and falls back to a name when there is none', () => {
    expect(songTitle('  Twinkle  ')).toBe('Twinkle')
    expect(songTitle('')).toBe(UNTITLED)
    expect(songTitle('   ')).toBe(UNTITLED)
  })

  it('is never longer than a score may be titled (students would drop a longer one)', () => {
    expect(songTitle('x'.repeat(500))).toHaveLength(200)
  })
})

describe('unsaved changes', () => {
  const saved = [song('a', 1)]

  it('sameScore compares what you can see and hear, not object identity', () => {
    expect(sameScore(mary, { ...mary, notes: mary.notes.map((note) => ({ ...note })) })).toBe(true)
    expect(sameScore(mary, { ...mary, title: 'x' })).toBe(false)
    expect(sameScore(mary, { ...mary, bpm: 120 })).toBe(false)
    expect(sameScore(mary, { ...mary, notes: mary.notes.slice(1) })).toBe(false)
    expect(sameScore(mary, { ...mary, notes: mary.notes.map((n, i) => (i === 0 ? { ...n, step: n.step + 1 } : n)) })).toBe(false)
    expect(sameScore(mary, { ...mary, notes: mary.notes.map((n, i) => (i === 0 ? { ...n, dur: 2 as const } : n)) })).toBe(false)
  })

  it('a tie counts: tying two notes makes a saved song unsaved, and a tie survives saving', () => {
    const tied = { ...mary, notes: mary.notes.map((n, i) => (i === 4 ? { ...n, tied: true as const } : n)) }
    expect(sameScore(mary, tied)).toBe(false)
    expect(hasUnsavedChanges(saved, 'a', tied)).toBe(true)
    const stored = songsFromRows([row('t', 1, tied)])
    expect(stored[0].score.notes[4].tied).toBe(true)
  })

  it('a label counts too (it is part of the song), and survives saving through the database row', () => {
    const labelled = { ...mary, notes: mary.notes.map((n, i) => (i === 2 ? { ...n, label: 'mf' } : n)) }
    expect(sameScore(mary, labelled)).toBe(false)
    expect(hasUnsavedChanges(saved, 'a', labelled)).toBe(true)
    const stored = songsFromRows(JSON.parse(JSON.stringify([row('l', 1, labelled)])))
    expect(stored[0].score.notes[2].label).toBe('mf')
    expect(stored[0].score.notes[3]).not.toHaveProperty('label')
    expect(sameScore(labelled, stored[0].score)).toBe(true)
  })

  it('a slur counts too, and survives saving', () => {
    const slurred = { ...mary, notes: mary.notes.map((n, i) => (i === 0 ? { ...n, slurred: true as const } : n)) }
    expect(sameScore(mary, slurred)).toBe(false)
    expect(hasUnsavedChanges(saved, 'a', slurred)).toBe(true)
    const stored = songsFromRows([row('s', 1, slurred)])
    expect(stored[0].score.notes[0].slurred).toBe(true)
  })

  it('the pitch of a rest does not count', () => {
    const rest = mary.notes.findIndex((note) => note.rest)
    const other = { ...mary, notes: mary.notes.map((n, i) => (i === rest ? { ...n, step: 9 } : n)) }
    expect(sameScore(mary, other)).toBe(true)
  })

  it('a song that is saved and untouched has nothing unsaved', () => {
    expect(hasUnsavedChanges(saved, 'a', mary)).toBe(false)
  })

  it('an edit makes it unsaved, and undoing the edit makes it saved again', () => {
    expect(hasUnsavedChanges(saved, 'a', { ...mary, title: 'Changed' })).toBe(true)
    expect(hasUnsavedChanges(saved, 'a', { ...mary, title: mary.title })).toBe(false)
  })

  it('a song never saved is unsaved once it has notes, and not before', () => {
    expect(hasUnsavedChanges(saved, null, mary)).toBe(true)
    expect(hasUnsavedChanges(saved, null, { ...mary, notes: [] })).toBe(false)
  })

  it('a song whose saved copy was deleted counts as never saved', () => {
    expect(hasUnsavedChanges([], 'a', mary)).toBe(true)
  })
})

describe('the starter songs in the library', () => {
  it('are ten, listed in the order they are written', () => {
    expect(starterSongs()).toHaveLength(10)
    expect(starterSongs().map((s) => s.score.title)).toEqual([
      'Twinkle, Twinkle, Little Star',
      'Mary Had a Little Lamb',
      'Hot Cross Buns',
      "Old MacDonald Had a Farm",
      'Baa, Baa, Black Sheep',
      'Itsy Bitsy Spider',
      'London Bridge Is Falling Down',
      'Rain, Rain, Go Away',
      'Au Clair de la Lune',
      'Lightly Row',
    ])
  })

  it('survive being stored as rows and read back, in the same order', () => {
    expect(songsFromRows(starterSongs().map(songToRow)).map((s) => s.id)).toEqual(starterSongs().map((s) => s.id))
  })

  it('all fit what the database accepts (an id of 1-64 characters)', () => {
    for (const { id } of starterSongs()) {
      expect(id.length).toBeGreaterThan(0)
      expect(id.length).toBeLessThanOrEqual(64)
    }
  })

  it('a starter saved again becomes the teacher\'s own and moves to the top', () => {
    const library = starterSongs()
    const lightlyRow = library.find((s) => s.id === 'starter-lightly-row')!
    const saved = upsertSong(library, { ...lightlyRow, savedAt: Date.UTC(2027, 0, 1) })
    expect(saved[0].id).toBe('starter-lightly-row')
    expect(saved).toHaveLength(10)
  })

  it('a teacher\'s own songs sit above the starters', () => {
    const library = upsertSong(starterSongs(), song('mine', Date.UTC(2026, 11, 14)))
    expect(library[0].id).toBe('mine')
    expect(library).toHaveLength(11)
  })

  it('a starter that was deleted is just not in the list', () => {
    expect(removeSong(starterSongs(), 'starter-hot-cross-buns').some((s) => s.id === 'starter-hot-cross-buns')).toBe(false)
  })

  it('knows a starter as it came, and not once the teacher has saved it again (or has a song of their own)', () => {
    const [first] = starterSongs()
    expect(isStarterSong(first)).toBe(true)
    expect(isStarterSong({ ...first, savedAt: Date.UTC(2027, 0, 1) })).toBe(false)
    expect(isStarterSong(song('mine', 5))).toBe(false)
  })
})
