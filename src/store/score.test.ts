import { beforeEach, describe, expect, it, vi } from 'vitest'
import { totalBeats } from '@/music/layout'
import { maryHadALittleLamb } from '@/music/seed'
import { hasUnsavedChanges, starterSongs, type SavedSong } from '@/music/songs'
import { LEAD_MS } from '@/realtime/clock'
import { useScoreStore, type SongsStatus } from '@/store/score'

/** A pretend song database that tests can break, or hold up mid-save. */
const db = vi.hoisted(() => ({ rows: new Map<string, unknown>(), failing: false, gate: Promise.resolve() }))
vi.mock('@/lib/songsDb', () => ({
  saveSongRow: async (song: SavedSong) => {
    await db.gate
    if (db.failing) return false
    db.rows.set(song.id, song)
    return true
  },
  deleteSongRow: async (id: string) => {
    await db.gate
    if (db.failing) return false
    db.rows.delete(id)
    return true
  },
}))

const store = () => useScoreStore.getState()
const notes = () => store().score.notes
const seed = maryHadALittleLamb.notes
const selected = () => notes().find((n) => n.id === store().selectedId)

beforeEach(() => {
  useScoreStore.setState(useScoreStore.getInitialState(), true)
})

describe('starting state', () => {
  it('loads the seed score with nothing selected and note input off', () => {
    expect(notes()).toBe(seed)
    expect(store().selectedId).toBeNull()
    expect(store().inputMode).toBe(false)
    expect(store().entryRest).toBe(false)
    expect(store().entryDur).toBe(1)
  })
})

describe('modes', () => {
  it('toggles note input and note/rest entry', () => {
    store().toggleInputMode()
    expect(store().inputMode).toBe(true)
    store().toggleEntryRest()
    expect(store().entryRest).toBe(true)
    store().setEntryRest(false)
    expect(store().entryRest).toBe(false)
  })

  it('Esc leaves note input first, then deselects', () => {
    store().select(seed[3].id)
    store().toggleInputMode()
    store().escape()
    expect(store().inputMode).toBe(false)
    expect(store().selectedId).toBe(seed[3].id) // still selected
    store().escape()
    expect(store().selectedId).toBeNull()
  })
})

describe('picking a duration', () => {
  it('with nothing selected, sets the length and starts note input', () => {
    store().pickDuration(2)
    expect(store().entryDur).toBe(2)
    expect(store().inputMode).toBe(true)
    expect(notes()).toBe(seed) // nothing was edited
  })

  it('in note input, only changes the length to write', () => {
    store().toggleInputMode()
    store().select(seed[0].id)
    store().pickDuration(0.5)
    expect(store().entryDur).toBe(0.5)
    expect(notes()).toBe(seed)
  })

  it('outside note input with a note selected, changes that note instead', () => {
    store().select(seed[0].id) // first quarter of bar 1
    store().pickDuration(2)
    expect(notes()[0]).toMatchObject({ id: seed[0].id, dur: 2 })
    expect(store().inputMode).toBe(false)
    expect(store().entryDur).toBe(2) // and it is the next length to write
    expect(store().past).toHaveLength(1)
  })

  it('writes a longer note that runs over the bar line as two tied notes', () => {
    store().select(seed[3].id) // fourth quarter of bar 1
    store().pickDuration(2)
    expect(store().notice).toBeNull()
    // The half note is a quarter in bar 1 tied to a quarter in bar 2 (which replaces the quarter that was there).
    expect(notes()[3]).toMatchObject({ id: seed[3].id, step: seed[3].step, dur: 1, tied: true })
    expect(notes()[4]).toMatchObject({ step: seed[3].step, dur: 1 })
    expect(notes()[4].id).not.toBe(seed[4].id)
    expect(notes()[4].tied).toBeUndefined()
    expect(notes()).toHaveLength(seed.length)
    expect(totalBeats(notes())).toBe(totalBeats(seed))
    expect(store().past).toHaveLength(1)
  })
})

describe('dotted notes', () => {
  it('the dot button dots the selected note: a quarter becomes a dotted quarter, and the eighth after it is a rest', () => {
    store().select(seed[0].id)
    store().toggleDot()
    expect(notes()[0]).toMatchObject({ id: seed[0].id, dur: 1.5 })
    expect(notes()[1]).toMatchObject({ rest: true, dur: 0.5 })
    expect(store().entryDur).toBe(1.5)
    expect(store().past).toHaveLength(1)
  })

  it('pressing it again takes the dot away', () => {
    store().select(seed[0].id)
    store().toggleDot()
    store().toggleDot()
    expect(notes()[0]).toMatchObject({ id: seed[0].id, dur: 1 })
  })

  it('while writing it dots the length to write, and the dot stays when the length changes', () => {
    store().toggleInputMode()
    store().pickDuration(1)
    store().toggleDot()
    expect(store().entryDur).toBe(1.5)
    store().pickDuration(2)
    expect(store().entryDur).toBe(3) // a dotted half
    store().pickDuration(4)
    expect(store().entryDur).toBe(4) // a whole note cannot be dotted: the dot goes
    expect(notes()).toBe(seed)
  })

  it('choosing a length for a selected note gives it the plain length', () => {
    store().select(seed[0].id)
    store().toggleDot()
    store().pickDuration(1)
    expect(notes()[0].dur).toBe(1)
  })

  it('refuses eighths and whole notes, with a reason', () => {
    store().select(seed[0].id)
    store().pickDuration(0.5) // an eighth
    store().toggleDot()
    expect(store().notice).toMatch(/Only quarter and half/)
    expect(notes()[0].dur).toBe(0.5)

    store().pickDuration(4) // a whole note
    store().toggleDot()
    expect(store().notice).toMatch(/Only quarter and half/)
    expect(notes()[0].dur).toBe(4)
  })

  it('refuses several notes at once', () => {
    store().select(seed[0].id)
    store().select(seed[2].id, true)
    store().toggleDot()
    expect(store().notice).toMatch(/one note at a time/)
    expect(notes()).toBe(seed)
  })

  it('with nothing selected it starts note input at a dotted length', () => {
    store().toggleDot()
    expect(store().inputMode).toBe(true)
    expect(store().entryDur).toBe(1.5)
    expect(notes()).toBe(seed)
  })
})

describe('slurring notes', () => {
  it('slurs the selected notes of different pitches, and the slur shows up in the score students get', () => {
    store().select(seed[0].id) // E4
    store().select(seed[2].id, true) // C4 (three notes: E D C)
    store().toggleSlur()
    expect(notes()[0].slurred).toBe(true)
    expect(notes()[1].slurred).toBe(true)
    expect(notes()[2].slurred).toBeUndefined()
    expect(store().published.notes[0].slurred).toBe(true)
    expect(store().anchorId).toBe(seed[0].id) // all three stay selected
    expect(store().selectedId).toBe(seed[2].id)
    expect(store().past).toHaveLength(1)
  })

  it('toggles: the same button takes the slur away, and undo brings it back', () => {
    store().select(seed[0].id)
    store().select(seed[2].id, true)
    store().toggleSlur()
    store().toggleSlur()
    expect(notes().some((n) => n.slurred)).toBe(false)
    store().undo()
    expect(notes()[0].slurred).toBe(true)
  })

  it('says why when the selection cannot be slurred', () => {
    store().toggleSlur()
    expect(store().notice).toMatch(/two or more notes/)
    store().select(seed[20].id) // bar 6 holds a quarter rest on beat 4: the last item here
    store().select(seed[21].id, true)
    store().toggleSlur()
    expect(store().notice).toMatch(/not rests/)
    expect(notes()).toBe(seed)
  })

  it('a note turned into a rest lets go of the slur', () => {
    store().select(seed[0].id)
    store().select(seed[1].id, true)
    store().toggleSlur()
    store().select(seed[1].id)
    store().toggleSelectedRest()
    expect(notes()[0].slurred).toBeUndefined()
  })
})

describe('tying notes', () => {
  /** Bar 2 of the seed is E E E(half): the first two are the same pitch. */
  it('ties the selected notes, and the tie shows up in the score students get', () => {
    store().select(seed[4].id)
    store().select(seed[5].id, true)
    store().toggleTie()
    expect(notes()[4].tied).toBe(true)
    expect(notes()[5].tied).toBeUndefined()
    expect(store().published.notes[4].tied).toBe(true)
    expect(store().selectedId).toBe(seed[5].id) // both stay selected
    expect(store().anchorId).toBe(seed[4].id)
    expect(store().past).toHaveLength(1)
  })

  it('toggles: the same button unties them again, and undo brings the tie back', () => {
    store().select(seed[4].id)
    store().select(seed[5].id, true)
    store().toggleTie()
    store().toggleTie()
    expect(notes()[4].tied).toBeUndefined()
    store().undo()
    expect(notes()[4].tied).toBe(true)
  })

  it('says why when the selection cannot be tied', () => {
    store().toggleTie()
    expect(store().notice).toMatch(/two or more notes/)
    store().select(seed[0].id)
    store().select(seed[1].id, true) // E then D: different pitches
    store().toggleTie()
    expect(store().notice).toMatch(/same pitch/)
    expect(notes()).toBe(seed)
  })

  it('a note that is turned into a rest lets go of its tie', () => {
    store().select(seed[4].id)
    store().select(seed[5].id, true)
    store().toggleTie()
    store().select(seed[5].id)
    store().toggleSelectedRest()
    expect(notes()[4].tied).toBeUndefined()
  })
})

describe('placing notes (click in note input)', () => {
  it('writes the current entry at the slot and pitch, and selects it', () => {
    store().toggleInputMode()
    store().pickDuration(2)
    store().placeAt(seed.length, 7) // append
    expect(notes()).toHaveLength(seed.length + 1)
    expect(selected()).toMatchObject({ step: 7, dur: 2, rest: false })
  })

  it('writes a rest when note/rest entry is on rest', () => {
    store().toggleInputMode()
    store().toggleEntryRest()
    store().placeAt(seed.length, 5)
    expect(selected()).toMatchObject({ rest: true, dur: 1 })
  })

  it('overwrites an existing note in place', () => {
    store().toggleInputMode()
    store().placeAt(0, 9)
    expect(notes()[0]).toMatchObject({ step: 9, dur: 1 })
    expect(notes()).toHaveLength(seed.length)
    expect(totalBeats(notes())).toBe(32)
  })

  it('writes a note that would cross a bar line as tied notes, and selects the last one', () => {
    store().pickDuration(4) // whole note, starts note input
    store().placeAt(1, 2) // whole note on beat 2: a dotted half to the bar line, tied to a quarter in the next bar
    expect(store().notice).toBeNull()
    expect(notes()[1]).toMatchObject({ step: 2, dur: 3, tied: true })
    expect(notes()[2]).toMatchObject({ step: 2, dur: 1 })
    expect(selected()).toBe(notes()[2]) // the next note is written after the whole thing
    expect(totalBeats(notes())).toBe(totalBeats(seed))
    expect(store().past).toHaveLength(1)
  })

  it('clears the notice on the next successful action', () => {
    store().toggleTie() // nothing selected: refused with a notice
    expect(store().notice).not.toBeNull()
    store().pickDuration(4)
    store().placeAt(0, 2)
    expect(store().notice).toBeNull()
  })
})

describe('editing the selection', () => {
  it('changes pitch, by octave with 7', () => {
    store().select(seed[0].id) // E4
    store().movePitch(1)
    expect(selected()?.step).toBe(1)
    store().movePitch(7)
    expect(selected()?.step).toBe(8)
  })

  it('pitch, delete and rest do nothing without a selection', () => {
    store().movePitch(1)
    store().deleteSelected()
    store().toggleSelectedRest()
    expect(notes()).toBe(seed)
    expect(store().past).toHaveLength(0)
  })

  it('A–G with nothing selected writes at the end of the music', () => {
    store().insertLetter('C')
    expect(notes()).toHaveLength(seed.length + 1)
    expect(store().selectedId).toBe(notes()[seed.length].id)
  })

  it('delete turns a note into a rest; the rest stays selected', () => {
    store().select(seed[1].id)
    store().deleteSelected()
    expect(selected()).toMatchObject({ rest: true, dur: 1 })
    expect(totalBeats(notes())).toBe(32)
  })

  it('"0" turns a note into a rest and back to the same pitch', () => {
    store().select(seed[2].id) // C4
    store().toggleSelectedRest()
    expect(selected()?.rest).toBe(true)
    store().toggleSelectedRest()
    expect(selected()).toMatchObject({ rest: false, step: -2 })
  })

  it('A–G writes after the selection in the nearest octave and selects it', () => {
    store().select(seed[0].id) // E4 (step 0)
    store().insertLetter('G')
    expect(selected()).toMatchObject({ step: 2, dur: 1, rest: false })
    expect(notes()[1].id).toBe(selected()?.id)
  })

  it('← / → move the selection', () => {
    store().selectAdjacent(1)
    expect(store().selectedId).toBe(seed[0].id)
    store().selectAdjacent(1)
    expect(store().selectedId).toBe(seed[1].id)
    store().selectAdjacent(-1)
    expect(store().selectedId).toBe(seed[0].id)
  })
})

describe('undo and redo', () => {
  it('undoes and redoes an edit, with its selection', () => {
    store().select(seed[0].id)
    store().movePitch(2)
    const edited = notes()
    store().undo()
    expect(notes()).toBe(seed)
    expect(store().selectedId).toBe(seed[0].id)
    store().redo()
    expect(notes()).toBe(edited)
  })

  it('walks back through several edits in order', () => {
    store().select(seed[0].id)
    store().movePitch(1)
    store().movePitch(1)
    store().movePitch(1)
    expect(selected()?.step).toBe(3)
    store().undo()
    expect(selected()?.step).toBe(2)
    store().undo()
    expect(selected()?.step).toBe(1)
    store().undo()
    expect(selected()?.step).toBe(0)
    store().undo() // nothing left: harmless
    expect(notes()).toBe(seed)
  })

  it('a new edit clears what could have been redone', () => {
    store().select(seed[0].id)
    store().movePitch(1)
    store().undo()
    expect(store().future).toHaveLength(1)
    store().movePitch(-1)
    expect(store().future).toHaveLength(0)
    store().redo() // nothing to redo
    expect(selected()?.step).toBe(-1)
  })

  it('does not record selection, mode changes or refused edits', () => {
    store().select(seed[0].id)
    store().toggleInputMode()
    store().selectAdjacent(1)
    store().toggleTie() // refused: a tie needs two or more notes
    expect(store().past).toHaveLength(0)
  })

  it('keeps at most 200 steps of history', () => {
    store().select(seed[0].id)
    for (let i = 0; i < 250; i++) store().movePitch(i % 2 === 0 ? 1 : -1)
    expect(store().past).toHaveLength(200)
  })
})

describe('selecting several notes', () => {
  const selectedIds = () => {
    const { anchorId, selectedId } = store()
    return { anchorId, selectedId }
  }

  it('a plain click selects one note and moves both ends there', () => {
    store().select(seed[2].id)
    expect(selectedIds()).toEqual({ anchorId: seed[2].id, selectedId: seed[2].id })
  })

  it('Shift+click grows the selection from the note first clicked', () => {
    store().select(seed[2].id)
    store().select(seed[6].id, true)
    expect(selectedIds()).toEqual({ anchorId: seed[2].id, selectedId: seed[6].id })
    store().select(seed[0].id, true) // and can swing back over the other side
    expect(selectedIds()).toEqual({ anchorId: seed[2].id, selectedId: seed[0].id })
  })

  it('Shift+click with nothing selected just selects that note', () => {
    store().select(seed[4].id, true)
    expect(selectedIds()).toEqual({ anchorId: seed[4].id, selectedId: seed[4].id })
  })

  it('a plain click after a range goes back to one note', () => {
    store().select(seed[0].id)
    store().select(seed[5].id, true)
    store().select(seed[3].id)
    expect(selectedIds()).toEqual({ anchorId: seed[3].id, selectedId: seed[3].id })
  })

  it('a plain click on empty staff deselects, but a Shift+click on empty staff keeps the selection', () => {
    store().select(seed[0].id)
    store().select(seed[3].id, true)
    store().select(null, true)
    expect(selectedIds()).toEqual({ anchorId: seed[0].id, selectedId: seed[3].id })
    store().select(null)
    expect(selectedIds()).toEqual({ anchorId: null, selectedId: null })
  })

  it('Shift+→ and Shift+← grow and shrink the selection', () => {
    store().select(seed[3].id)
    store().selectAdjacent(1, true)
    store().selectAdjacent(1, true)
    expect(selectedIds()).toEqual({ anchorId: seed[3].id, selectedId: seed[5].id })
    store().selectAdjacent(-1, true)
    expect(selectedIds()).toEqual({ anchorId: seed[3].id, selectedId: seed[4].id })
  })

  it('plain ← / → move on from the active end and drop back to one note', () => {
    store().select(seed[2].id)
    store().select(seed[5].id, true)
    store().selectAdjacent(1)
    expect(selectedIds()).toEqual({ anchorId: seed[6].id, selectedId: seed[6].id })
  })

  it('Ctrl/Cmd+A selects every note, and leaves note input', () => {
    store().toggleInputMode()
    store().selectAll()
    expect(selectedIds()).toEqual({ anchorId: seed[0].id, selectedId: seed[seed.length - 1].id })
    expect(store().inputMode).toBe(false)
  })

  it('Esc deselects the whole range', () => {
    store().selectAll()
    store().escape()
    expect(selectedIds()).toEqual({ anchorId: null, selectedId: null })
  })

  describe('bulk edits', () => {
    it('↑ moves every selected note, as one undo step, and keeps the range selected', () => {
      store().select(seed[0].id)
      store().select(seed[3].id, true)
      store().movePitch(1)
      expect(notes().slice(0, 4).map((n, i) => n.step - seed[i].step)).toEqual([1, 1, 1, 1])
      expect(notes().slice(4)).toEqual(seed.slice(4)) // nothing else moved
      expect(selectedIds()).toEqual({ anchorId: seed[0].id, selectedId: seed[3].id })
      expect(store().past).toHaveLength(1)
      store().undo()
      expect(notes()).toBe(seed)
      expect(selectedIds()).toEqual({ anchorId: seed[0].id, selectedId: seed[3].id })
    })

    it('Select all, then Shift+↑ moves the whole tune up an octave', () => {
      store().selectAll()
      store().movePitch(7)
      const moved = notes().filter((n) => !n.rest)
      const original = seed.filter((n) => !n.rest)
      // the highest note stops at C6, and every note moved by the same amount
      const amount = moved[0].step - original[0].step
      expect(amount).toBeGreaterThan(0)
      expect(moved.every((n, i) => n.step - original[i].step === amount)).toBe(true)
    })

    it('Delete turns the whole selection into rests and keeps it selected', () => {
      store().select(seed[0].id)
      store().select(seed[3].id, true)
      store().deleteSelected()
      expect(notes().slice(0, 4).every((n) => n.rest)).toBe(true)
      expect(notes()).toHaveLength(seed.length)
      expect(selectedIds()).toEqual({ anchorId: seed[0].id, selectedId: seed[3].id })
    })

    it('Select all + Delete clears the score', () => {
      store().selectAll()
      store().deleteSelected()
      expect(notes()).toEqual([])
      expect(selectedIds()).toEqual({ anchorId: null, selectedId: null })
      store().undo()
      expect(notes()).toBe(seed)
      expect(selectedIds()).toEqual({ anchorId: seed[0].id, selectedId: seed[seed.length - 1].id }) // the whole selection is back
    })

    it('Deleting a run that ends the score removes the rests it leaves, and selects the last note left', () => {
      store().select(seed[20].id)
      store().select(seed[seed.length - 1].id, true)
      store().deleteSelected()
      expect(notes()).toHaveLength(20)
      expect(selectedIds()).toEqual({ anchorId: seed[19].id, selectedId: seed[19].id })
    })

    it('0 turns the selection into rests, and back again', () => {
      store().select(seed[0].id)
      store().select(seed[2].id, true)
      store().toggleSelectedRest()
      expect(notes().slice(0, 3).every((n) => n.rest)).toBe(true)
      store().toggleSelectedRest()
      expect(notes().slice(0, 3)).toEqual(seed.slice(0, 3))
    })

    it('a length key refuses with a range selected, but still sets the next length to write', () => {
      store().select(seed[0].id)
      store().select(seed[3].id, true)
      store().pickDuration(2)
      expect(notes()).toBe(seed)
      expect(store().notice).toMatch(/one note at a time/)
      expect(store().entryDur).toBe(2)
      expect(store().inputMode).toBe(false)
      expect(store().past).toHaveLength(0)
    })

    it('A–G writes after the last selected note and selects only the new one', () => {
      store().select(seed[0].id)
      store().select(seed[1].id, true)
      store().insertLetter('G')
      expect(notes()[2]).toMatchObject({ rest: false, dur: 1 }) // overwrote what was after the selection
      expect(notes()[2].id).not.toBe(seed[2].id)
      expect(selectedIds()).toEqual({ anchorId: notes()[2].id, selectedId: notes()[2].id })
    })

    it('writing in note input collapses the selection onto the new note', () => {
      store().selectAll()
      store().toggleInputMode()
      store().placeAt(seed.length, 2)
      const added = notes()[seed.length]
      expect(selectedIds()).toEqual({ anchorId: added.id, selectedId: added.id })
    })
  })
})

describe('receiving a score (student side)', () => {
  const incoming = { ...maryHadALittleLamb, title: 'From the teacher', notes: seed.slice(0, 3) }

  it('replaces the score and clears everything an editor would keep', () => {
    store().select(seed[5].id)
    store().toggleInputMode()
    store().deleteSelected()
    store().receiveScore(incoming)
    expect(store().score).toBe(incoming)
    expect(store().selectedId).toBeNull()
    expect(store().anchorId).toBeNull()
    expect(store().inputMode).toBe(false)
    expect(store().past).toEqual([])
    expect(store().future).toEqual([])
  })

  it('does not count as an edit the student could undo', () => {
    store().receiveScore(incoming)
    store().undo()
    expect(store().score).toBe(incoming)
  })

  it('can arrive again and again as the teacher keeps editing', () => {
    store().receiveScore(incoming)
    const next = { ...incoming, notes: seed.slice(0, 5) }
    store().receiveScore(next)
    expect(notes()).toHaveLength(5)
  })
})

describe('Live edits and "Send changes"', () => {
  it('starts with students seeing exactly what the teacher has', () => {
    expect(store().liveEdits).toBe(true)
    expect(store().published).toBe(store().score)
  })

  it('with Live edits on, every edit reaches students at once', () => {
    store().select(seed[0].id)
    store().movePitch(1)
    expect(store().published).toBe(store().score)
    store().undo()
    expect(store().published).toBe(store().score)
    store().redo()
    expect(store().published).toBe(store().score)
  })

  it('with Live edits off, edits stay private until sent', () => {
    store().setLiveEdits(false)
    store().select(seed[0].id)
    store().movePitch(1)
    store().movePitch(1)
    expect(store().published.notes).toBe(seed) // students still have the original
    expect(store().score.notes).not.toBe(seed)
    store().sendChanges()
    expect(store().published).toBe(store().score)
  })

  it('turning Live edits back on sends whatever was held back', () => {
    store().setLiveEdits(false)
    store().select(seed[0].id)
    store().movePitch(1)
    store().setLiveEdits(true)
    expect(store().published).toBe(store().score)
  })

  it('undo while private still leaves students alone', () => {
    store().setLiveEdits(false)
    store().select(seed[0].id)
    store().movePitch(1)
    store().undo()
    expect(store().published.notes).toBe(seed)
  })
})

describe('class settings', () => {
  it('toggles what students see', () => {
    store().setShowNoteNames(true)
    store().setFollowMusic(false)
    expect(store().display).toEqual({ showNoteNames: true, followMusic: false, section: null, highlights: [] })
  })

  it('tempo: whole numbers between 40 and 200', () => {
    store().setBpm(130.4)
    expect(store().score.bpm).toBe(130)
    store().setBpm(500)
    expect(store().score.bpm).toBe(200)
    store().setBpm(3)
    expect(store().score.bpm).toBe(40)
  })

  it('tempo: with Live edits off students keep their copy, and the tempo still applies for the teacher', () => {
    store().setLiveEdits(false)
    const before = store().published
    store().setBpm(120)
    expect(store().score.bpm).toBe(120)
    expect(store().published).toBe(before)
  })

  it('changing the tempo while playing stops the music, so the clicks and the notes never run at two speeds', () => {
    store().play(5000)
    store().setBpm(60)
    expect(store().transport.action).toBe('stop')
    expect(store().score.bpm).toBe(60)
  })

  it('changing the tempo to the same value does nothing', () => {
    const before = store().score
    store().setBpm(before.bpm)
    expect(store().score).toBe(before)
  })
})

describe('metronome', () => {
  it('starts off, with no count-in', () => {
    expect(store().metronome).toEqual({ on: false, beatsPerBar: 4, countInBars: 0, click: 'click' })
  })

  it('switches on and off: it is a click along with the song, nothing starts or stops by itself', () => {
    store().toggleMetronome()
    expect(store().metronome.on).toBe(true)
    expect(store().transport.action).toBe('stop')
    store().toggleMetronome()
    expect(store().metronome.on).toBe(false)
  })

  it('can be switched while the music plays, and the music carries on', () => {
    store().play(5000)
    const { startAt } = store().transport
    store().toggleMetronome()
    expect(store().metronome.on).toBe(true)
    expect(store().transport).toMatchObject({ action: 'play', startAt })
  })

  it('takes beats per bar, count-in and click sound', () => {
    store().setMetronomeOptions({ beatsPerBar: 3, countInBars: 2, click: 'wood' })
    expect(store().metronome).toMatchObject({ beatsPerBar: 3, countInBars: 2, click: 'wood' })
  })

  it('changing one option keeps the others', () => {
    store().setMetronomeOptions({ countInBars: 1 })
    store().setMetronomeOptions({ click: 'beep' })
    expect(store().metronome).toMatchObject({ on: false, beatsPerBar: 4, countInBars: 1, click: 'beep' })
  })

  it('setting an option to what it already is changes nothing', () => {
    const before = store().metronome
    store().setMetronomeOptions({ countInBars: before.countInBars })
    expect(store().metronome).toBe(before)
  })
})

describe('count-in', () => {
  it('plays straight away with no count-in by default: the music starts a moment ahead', () => {
    store().setBpm(120)
    store().play(5000)
    expect(store().transport).toMatchObject({ countIn: 0, startAt: 5000 + LEAD_MS })
  })

  it('one bar: four clicks first, so the music starts four beats after the clicks begin', () => {
    store().setBpm(120) // 500 ms a beat
    store().setMetronomeOptions({ countInBars: 1 })
    store().play(5000)
    expect(store().transport).toMatchObject({ countIn: 4, startAt: 5000 + LEAD_MS + 4 * 500 })
  })

  it('two bars: eight clicks first', () => {
    store().setBpm(120)
    store().setMetronomeOptions({ countInBars: 2 })
    store().play(5000)
    expect(store().transport).toMatchObject({ countIn: 8, startAt: 5000 + LEAD_MS + 8 * 500 })
  })

  it('a bar is as long as the beats per bar', () => {
    store().setBpm(120)
    store().setMetronomeOptions({ countInBars: 2, beatsPerBar: 3 })
    store().play(5000)
    expect(store().transport).toMatchObject({ countIn: 6, startAt: 5000 + LEAD_MS + 6 * 500 })
  })

  it('does not depend on the metronome being on', () => {
    store().setMetronomeOptions({ countInBars: 1 })
    expect(store().metronome.on).toBe(false)
    store().play(5000)
    expect(store().transport.countIn).toBe(4)
  })

  it('is worked out again at every Play', () => {
    store().setMetronomeOptions({ countInBars: 1 })
    store().play(5000)
    store().setMetronomeOptions({ countInBars: 0 })
    store().play(9000)
    expect(store().transport).toMatchObject({ countIn: 0, startAt: 9000 + LEAD_MS })
  })

  it('follows the tempo', () => {
    store().setBpm(60) // 1000 ms a beat
    store().setMetronomeOptions({ countInBars: 1 })
    store().play(0)
    expect(store().transport.startAt).toBe(LEAD_MS + 4000)
  })
})

describe('playing for everyone', () => {
  it('plays from a moment ahead with the current settings', () => {
    store().setLoop(true)
    store().setHearPlayback(false)
    store().setBpm(90)
    store().play(5000)
    expect(store().transport).toEqual({
      action: 'play',
      startAt: 5000 + LEAD_MS,
      bpm: 90,
      loop: true,
      sound: false,
      section: null,
      voice: 'piano',
      countIn: 0,
    })
  })

  it('stops', () => {
    store().play(5000)
    store().stopPlaying()
    expect(store().transport.action).toBe('stop')
  })

  it('stopping when nothing is playing changes nothing', () => {
    const before = store().transport
    store().stopPlaying()
    expect(store().transport).toBe(before)
  })

  it('loop and sound take effect on music that is already playing', () => {
    store().play(5000)
    store().setLoop(true)
    store().setHearPlayback(false)
    expect(store().transport).toMatchObject({ action: 'play', loop: true, sound: false })
  })

  it('loop and sound do not start anything by themselves', () => {
    store().setLoop(true)
    expect(store().transport.action).toBe('stop')
  })

  it('an edit stops the music, because it was planned from the old notes', () => {
    store().play(5000)
    store().select(seed[0].id)
    store().movePitch(1)
    expect(store().transport.action).toBe('stop')
  })

  it('so does undo, and a tempo change', () => {
    store().select(seed[0].id)
    store().movePitch(1)
    store().play(5000)
    store().undo()
    expect(store().transport.action).toBe('stop')
    store().play(6000)
    store().setBpm(60)
    expect(store().transport.action).toBe('stop')
  })

  it('a refused edit leaves the music playing', () => {
    store().play(5000)
    store().select(seed[3].id)
    store().toggleTie() // refused: a tie needs two or more notes
    expect(store().transport.action).toBe('play')
  })
})

describe('student side', () => {
  it('receiving a score also makes it the published one', () => {
    const incoming = { ...maryHadALittleLamb, notes: seed.slice(0, 2) }
    store().receiveScore(incoming)
    expect(store().published).toBe(incoming)
  })

  it('takes display, metronome and transport as sent', () => {
    store().receiveDisplay({ showNoteNames: true, followMusic: false, section: null, highlights: [{ from: 0, to: 2, color: 'green' }] })
    const metronome = { on: true, beatsPerBar: 3, countInBars: 2 as const, click: 'beep' as const }
    const transport = {
      action: 'play' as const,
      startAt: 654_321,
      bpm: 70,
      loop: true,
      sound: false,
      section: null,
      voice: 'guitar' as const,
      countIn: 6,
    }
    store().receiveMetronome(metronome)
    store().receiveTransport(transport)
    expect(store().display).toEqual({ showNoteNames: true, followMusic: false, section: null, highlights: [{ from: 0, to: 2, color: 'green' }] })
    expect(store().metronome).toBe(metronome)
    expect(store().transport).toBe(transport)
  })

  it('remembers the clock offset and whether sound is unlocked', () => {
    expect(store().clockOffset).toBeNull()
    expect(store().audioReady).toBe(false)
    store().setClockOffset(-4321)
    store().setAudioReady(true)
    expect(store().clockOffset).toBe(-4321)
    expect(store().audioReady).toBe(true)
    store().setClockOffset(null) // a new visit starts again without a measurement
    expect(store().clockOffset).toBeNull()
  })

  it('keeps the teacher\'s list of connected students', () => {
    store().setStudents([{ id: 'a', name: 'Mia', device: 'iPad', preview: false }])
    expect(store().students).toEqual([{ id: 'a', name: 'Mia', device: 'iPad', preview: false }])
  })
})

describe('the instrument', () => {
  it('starts as the piano', () => {
    expect(store().voice).toBe('piano')
  })

  it('goes out with Play, so every device plays the same one', () => {
    store().setVoice('guitar')
    store().play(5000)
    expect(store().transport.voice).toBe('guitar')
  })

  it('changes at once on music that is already playing, and starts nothing by itself', () => {
    store().setVoice('epiano')
    expect(store().transport.action).toBe('stop')
    store().play(5000)
    store().setVoice('guitar')
    expect(store().transport).toMatchObject({ action: 'play', voice: 'guitar' })
  })
})

describe('a section to practise', () => {
  /** Select notes `from`..`to` (indexes into the seed). */
  const selectRun = (from: number, to: number) => {
    store().select(seed[from].id)
    store().select(seed[to].id, true)
  }

  it('marks the selected notes, in beats, and turns Loop on', () => {
    selectRun(4, 6) // bar 2: E E E(half) → beats 4..8
    store().toggleSection()
    expect(store().display.section).toEqual({ from: 4, to: 8 })
    expect(store().loop).toBe(true)
  })

  it('marks a single note too', () => {
    store().select(seed[0].id)
    store().toggleSection()
    expect(store().display.section).toEqual({ from: 0, to: 1 })
  })

  it('does not change the selection, so editing can carry on', () => {
    selectRun(4, 6)
    store().toggleSection()
    expect(store().anchorId).toBe(seed[4].id)
    expect(store().selectedId).toBe(seed[6].id)
  })

  it('clears when pressed again, with the same notes selected or none', () => {
    selectRun(4, 6)
    store().toggleSection()
    store().toggleSection()
    expect(store().display.section).toBeNull()
    selectRun(4, 6)
    store().toggleSection()
    store().select(null)
    store().toggleSection()
    expect(store().display.section).toBeNull()
  })

  it('moves to a different selection when pressed with one', () => {
    selectRun(4, 6)
    store().toggleSection()
    selectRun(7, 9) // bar 3
    store().toggleSection()
    expect(store().display.section).toEqual({ from: 8, to: 12 })
  })

  it('asks for a selection when there is nothing to mark', () => {
    store().toggleSection()
    expect(store().display.section).toBeNull()
    expect(store().notice).toMatch(/select/i)
    expect(store().loop).toBe(false)
  })

  it('leaves Loop as it was when the section is cleared', () => {
    selectRun(0, 3)
    store().toggleSection()
    store().clearSection()
    expect(store().display.section).toBeNull()
    expect(store().loop).toBe(true)
  })

  it('goes out with Play, and keeps being "the section" while the music plays', () => {
    selectRun(4, 6)
    store().toggleSection()
    store().play(5000)
    expect(store().transport.section).toEqual({ from: 4, to: 8 })
  })

  it('changing or clearing it stops the music, which was planned for the old one', () => {
    selectRun(4, 6)
    store().toggleSection()
    store().play(5000)
    store().clearSection()
    expect(store().transport.action).toBe('stop')
    selectRun(4, 6)
    store().toggleSection()
    store().play(6000)
    selectRun(7, 9)
    store().toggleSection()
    expect(store().transport.action).toBe('stop')
  })

  it('clearing when there is none changes nothing', () => {
    const before = store().display
    store().clearSection()
    expect(store().display).toBe(before)
  })

  it('survives a pitch change, even inside the section', () => {
    selectRun(4, 6)
    store().toggleSection()
    store().movePitch(1)
    expect(store().display.section).toEqual({ from: 4, to: 8 })
  })

  it('survives music written after it', () => {
    selectRun(0, 3)
    store().toggleSection()
    store().select(seed[seed.length - 1].id)
    store().deleteSelected()
    expect(store().display.section).toEqual({ from: 0, to: 4 })
  })

  it('goes when an edit moves the beats under it', () => {
    selectRun(4, 6)
    store().toggleSection()
    store().select(seed[0].id)
    store().pickDuration(2) // the first note gets longer: everything after it moves
    expect(store().display.section).toBeNull()
  })

  it('goes when a note is written over one of its notes', () => {
    selectRun(4, 6)
    store().toggleSection()
    store().toggleInputMode()
    store().placeAt(5, 3)
    expect(store().display.section).toBeNull()
  })

  it('goes when another song is opened', () => {
    selectRun(4, 6)
    store().toggleSection()
    store().newSong()
    expect(store().display.section).toBeNull()
  })

  it('a student just takes the one the teacher sent', () => {
    const display = { showNoteNames: false, followMusic: true, section: { from: 4, to: 8 }, highlights: [] }
    store().receiveDisplay(display)
    expect(store().display.section).toEqual({ from: 4, to: 8 })
  })
})

describe('highlights', () => {
  /** Select notes `from`..`to` (indexes into the seed). */
  const selectRun = (from: number, to: number) => {
    store().select(seed[from].id)
    store().select(seed[to].id, true)
  }

  it('colours the selected notes, in beats', () => {
    selectRun(4, 6) // bar 2 → beats 4..8
    store().highlightSelection('yellow')
    expect(store().display.highlights).toEqual([{ from: 4, to: 8, color: 'yellow' }])
  })

  it('the Highlight button (and H) uses the colour picked last, yellow to begin with, and again takes it off', () => {
    expect(store().highlightColor).toBe('yellow')
    selectRun(4, 6)
    store().quickHighlight()
    expect(store().display.highlights).toEqual([{ from: 4, to: 8, color: 'yellow' }])
    store().quickHighlight()
    expect(store().display.highlights).toEqual([])
    store().highlightSelection('purple')
    expect(store().highlightColor).toBe('purple')
    selectRun(0, 1)
    store().quickHighlight()
    expect(store().display.highlights).toEqual([{ from: 0, to: 2, color: 'purple' }, { from: 4, to: 8, color: 'purple' }])
  })

  it('taking the colour off (the eraser) does not change the colour the button uses', () => {
    selectRun(4, 6)
    store().highlightSelection('pink')
    store().highlightSelection(null)
    expect(store().highlightColor).toBe('pink')
  })

  it('with nothing selected the button says what to do', () => {
    store().quickHighlight()
    expect(store().display.highlights).toEqual([])
    expect(store().notice).toMatch(/select the notes to highlight/i)
  })

  it('colours a single note too, and leaves the selection as it was', () => {
    store().select(seed[1].id)
    store().highlightSelection('green')
    expect(store().display.highlights).toEqual([{ from: 1, to: 2, color: 'green' }])
    expect(store().selectedId).toBe(seed[1].id)
  })

  it('picking the colour the notes already have takes it off again', () => {
    selectRun(4, 6)
    store().highlightSelection('pink')
    store().highlightSelection('pink')
    expect(store().display.highlights).toEqual([])
  })

  it('picking another colour paints over it; null takes the colour off just the selected notes', () => {
    selectRun(0, 6)
    store().highlightSelection('yellow')
    selectRun(2, 3)
    store().highlightSelection('purple')
    expect(store().display.highlights).toEqual([
      { from: 0, to: 2, color: 'yellow' },
      { from: 2, to: 4, color: 'purple' },
      { from: 4, to: 8, color: 'yellow' },
    ])
    store().highlightSelection(null)
    expect(store().display.highlights).toEqual([
      { from: 0, to: 2, color: 'yellow' },
      { from: 4, to: 8, color: 'yellow' },
    ])
  })

  it('needs a selection: without one it says what to do and changes nothing', () => {
    store().highlightSelection('yellow')
    expect(store().display.highlights).toEqual([])
    expect(store().notice).toMatch(/select the notes to highlight/i)
  })

  it('clears them all', () => {
    selectRun(0, 2)
    store().highlightSelection('yellow')
    selectRun(8, 9)
    store().highlightSelection('green')
    store().clearHighlights()
    expect(store().display.highlights).toEqual([])
  })

  it('changes nothing in the song: not the notes, the history, or what counts as unsaved', () => {
    const before = store().score
    selectRun(4, 6)
    store().highlightSelection('yellow')
    expect(store().score).toBe(before)
    expect(store().past).toEqual([])
    expect(hasUnsavedChanges(store().songs, store().songId, store().score)).toBe(hasUnsavedChanges(store().songs, store().songId, before))
  })

  it('is sent to the students by the display message, and a student just takes what was sent', () => {
    store().receiveDisplay({ showNoteNames: false, followMusic: true, section: null, highlights: [{ from: 0, to: 4, color: 'pink' }] })
    expect(store().display.highlights).toEqual([{ from: 0, to: 4, color: 'pink' }])
  })

  it('stay on their notes when only pitches change, or notes are added after them', () => {
    selectRun(4, 6)
    store().highlightSelection('yellow')
    const highlights = store().display.highlights
    store().select(seed[0].id)
    store().movePitch(1)
    store().select(seed[20].id)
    store().movePitch(-1)
    expect(store().display.highlights).toEqual(highlights)
  })

  it('go when an edit moves the beats under them (a length change before them)', () => {
    selectRun(8, 9)
    store().highlightSelection('green')
    selectRun(4, 6)
    store().highlightSelection('yellow')
    store().select(seed[5].id) // a quarter inside the yellow band
    store().pickDuration(2)
    expect(store().display.highlights).toEqual([]) // the quarter now takes 2 beats: everything from there on moved
  })

  it('only the highlights an edit moved go: the ones before it stay', () => {
    selectRun(0, 2)
    store().highlightSelection('green')
    selectRun(8, 9)
    store().highlightSelection('yellow')
    store().select(seed[5].id)
    store().pickDuration(2)
    expect(store().display.highlights).toEqual([{ from: 0, to: 3, color: 'green' }])
  })

  it('go when another song is opened or a new one started', () => {
    selectRun(4, 6)
    store().highlightSelection('yellow')
    store().newSong()
    expect(store().display.highlights).toEqual([])
  })

  it('keep the other class settings when they go', () => {
    store().setShowNoteNames(true)
    selectRun(4, 6)
    store().highlightSelection('yellow')
    store().newSong()
    expect(store().display.showNoteNames).toBe(true)
  })

  it('refuses a highlight that would be one too many for a lesson', () => {
    const many = Array.from({ length: 200 }, (_, i) => ({ from: i * 2, to: i * 2 + 1, color: 'yellow' as const }))
    store().receiveDisplay({ showNoteNames: false, followMusic: true, section: null, highlights: many })
    store().select(seed[1].id) // beats 1–2: the gap between the first two bands
    store().highlightSelection('green')
    expect(store().display.highlights).toHaveLength(200)
    expect(store().notice).toMatch(/too many highlights/i)
  })
})

describe('selecting a stretch of beats', () => {
  it('selects the notes that start inside it, anchor first', () => {
    store().selectRange({ from: 4, to: 8 })
    expect(store().anchorId).toBe(seed[4].id)
    expect(store().selectedId).toBe(seed[6].id)
  })

  it('does nothing when there are no notes there', () => {
    store().select(seed[0].id)
    store().selectRange({ from: 900, to: 904 })
    expect(store().selectedId).toBe(seed[0].id)
  })

  it('lets the existing actions work on it', () => {
    store().selectRange({ from: 4, to: 8 })
    store().movePitch(1)
    expect(notes().slice(4, 7).map((n) => n.step)).toEqual(seed.slice(4, 7).map((n) => n.step + 1))
  })
})

describe('labels', () => {
  it('opens the box for one selected note', () => {
    store().select(seed[2].id)
    store().openLabelEditor()
    expect(store().labelEditorOpen).toBe(true)
  })

  it('wants exactly one note: with none, or a run, it says so and stays shut', () => {
    store().openLabelEditor()
    expect(store().labelEditorOpen).toBe(false)
    expect(store().notice).toMatch(/select one note/i)
    store().select(seed[0].id)
    store().select(seed[2].id, true)
    store().openLabelEditor()
    expect(store().labelEditorOpen).toBe(false)
  })

  it('writes the label on the selected note, closes the box, and can be undone', () => {
    store().select(seed[2].id)
    store().openLabelEditor()
    store().setLabel('  3 ')
    expect(store().labelEditorOpen).toBe(false)
    expect(notes()[2].label).toBe('3')
    expect(notes().filter((n) => n.label !== undefined)).toHaveLength(1)
    store().undo()
    expect(notes()[2].label).toBeUndefined()
    store().redo()
    expect(notes()[2].label).toBe('3')
  })

  it('writing nothing takes the label away', () => {
    store().select(seed[2].id)
    store().setLabel('3')
    store().setLabel('')
    expect(notes()[2]).not.toHaveProperty('label')
  })

  it('goes out with the score (students get it), and counts as a change while Live edits is off', () => {
    store().setLiveEdits(false)
    store().select(seed[2].id)
    store().setLabel('mf')
    expect(store().published.notes[2].label).toBeUndefined()
    store().sendChanges()
    expect(store().published.notes[2].label).toBe('mf')
  })

  it('makes the song unsaved, because it is saved with the song', () => {
    const labelled = { ...store().score, notes: store().score.notes.map((n, i) => (i === 2 ? { ...n, label: 'x' } : n)) }
    expect(hasUnsavedChanges([{ id: 'a', savedAt: 1, score: store().score }], 'a', labelled)).toBe(true)
  })

  it('is closed when another song opens', () => {
    store().select(seed[2].id)
    store().openLabelEditor()
    store().newSong()
    expect(store().labelEditorOpen).toBe(false)
  })
})

describe('saved songs', () => {
  beforeEach(() => {
    db.rows.clear()
    db.failing = false
    db.gate = Promise.resolve()
    store().setLibrary([]) // signed in, with nothing saved yet
  })

  it('saves the song on screen, lists it, and stores it in the account', async () => {
    expect(await store().saveSong(1000)).toBe(true)
    expect(store().songs).toHaveLength(1)
    expect(store().songs[0]).toMatchObject({ savedAt: 1000, score: { title: 'Mary Had a Little Lamb' } })
    expect(store().songId).toBe(store().songs[0].id)
    expect(db.rows.get(store().songId!)).toEqual(store().songs[0])
  })

  it('saving again updates that song instead of adding another', async () => {
    await store().saveSong(1000)
    store().setTitle('Mary (slow)')
    store().setBpm(60)
    await store().saveSong(2000)
    expect(store().songs).toHaveLength(1)
    expect(store().songs[0]).toMatchObject({ savedAt: 2000, score: { title: 'Mary (slow)', bpm: 60 } })
    expect(db.rows.size).toBe(1)
  })

  it('keeps the notes, tempo and title exactly, and opens them again', async () => {
    store().select(seed[0].id)
    store().movePitch(2)
    await store().saveSong(1000)
    const saved = store().songs[0]
    store().newSong()
    store().openSong(saved.id)
    expect(store().score).toEqual(saved.score)
    expect(notes()[0].step).toBe(seed[0].step + 2)
    expect(store().songId).toBe(saved.id)
  })

  describe('the library arriving', () => {
    it('opens on the default score already counted as saved (it is a starter), so opening a song does not warn', () => {
      store().setLibrary(starterSongs())
      expect(store().songId).toBe('starter-mary')
      const { songs, songId, score } = store()
      expect(hasUnsavedChanges(songs, songId, score)).toBe(false)
    })

    it('leaves the default score unsaved when the teacher has deleted that starter', () => {
      store().setLibrary(starterSongs().filter((song) => song.id !== 'starter-mary'))
      expect(store().songId).toBeNull()
    })

    it('leaves what is on screen unsaved when it is not in the library', () => {
      store().setTitle('Something I wrote before signing in')
      store().setLibrary(starterSongs())
      expect(store().songId).toBeNull()
      expect(hasUnsavedChanges(store().songs, store().songId, store().score)).toBe(true)
    })

    it('says the songs are ready', () => {
      store().setSongsStatus('loading')
      store().setLibrary(starterSongs())
      expect(store().songsStatus).toBe('ready')
      expect(store().songs).toHaveLength(10)
    })

    it('keeps the song that is open open when the library is fetched again', () => {
      store().setLibrary(starterSongs())
      store().openSong('starter-twinkle')
      store().setLibrary(starterSongs())
      expect(store().songId).toBe('starter-twinkle')
    })

    it('a starter song opens like any saved one, and deleting it removes it from the list', async () => {
      store().setLibrary(starterSongs())
      store().openSong('starter-hot-cross-buns')
      expect(store().score.title).toBe('Hot Cross Buns')
      expect(store().songId).toBe('starter-hot-cross-buns')
      expect(notes().length).toBeGreaterThan(0)
      expect(await store().deleteSong('starter-hot-cross-buns')).toBe(true)
      expect(store().songs).toHaveLength(9)
    })
  })

  describe('signed out', () => {
    it('clears the songs and forgets which one was open, keeping the music on screen', () => {
      store().setLibrary(starterSongs())
      expect(store().songId).toBe('starter-mary')
      store().clearLibrary()
      expect(store().songs).toEqual([])
      expect(store().songId).toBeNull()
      expect(store().songsStatus).toBe('signed-out')
      expect(notes()).toBe(seed)
    })

    it.each<SongsStatus>(['loading', 'signed-out', 'unconfigured', 'error'])('cannot save while the songs are %s, and does not try', async (status) => {
      store().setSongsStatus(status)
      expect(await store().saveSong(1000)).toBe(false)
      expect(db.rows.size).toBe(0)
      expect(store().songs).toEqual([])
      expect(store().songId).toBeNull()
    })
  })

  it('saves a copy as a new song with its own name, and carries on with the copy', async () => {
    await store().saveSong(1000)
    const original = store().songId
    await store().saveSong(2000, true)
    expect(store().songs).toHaveLength(2)
    expect(db.rows.size).toBe(2)
    expect(store().songId).not.toBe(original)
    expect(store().score.title).toBe('Mary Had a Little Lamb (copy)')
    expect(store().songs.map((song) => song.score.title).sort()).toEqual(['Mary Had a Little Lamb', 'Mary Had a Little Lamb (copy)'])
  })

  it('"save a copy" of a song never saved just saves it', async () => {
    await store().saveSong(1000, true)
    expect(store().songs).toHaveLength(1)
    expect(store().score.title).toBe('Mary Had a Little Lamb')
  })

  it('gives a nameless song a name, on screen too', async () => {
    store().setTitle('   ')
    await store().saveSong(1000)
    expect(store().songs[0].score.title).toBe('Untitled song')
    expect(store().score.title).toBe('Untitled song')
  })

  it('keeps what was written while the save was on its way, and shows it as unsaved', async () => {
    let release = () => {}
    db.gate = new Promise<void>((resolve) => (release = resolve))
    const saving = store().saveSong(1000)
    store().setTitle('Written during the save')
    release()
    expect(await saving).toBe(true)
    expect(store().score.title).toBe('Written during the save')
    expect(store().songs[0].score.title).toBe('Mary Had a Little Lamb')
    expect(store().songId).toBe(store().songs[0].id)
    expect(hasUnsavedChanges(store().songs, store().songId, store().score)).toBe(true)
  })

  it('tells the caller when it could not be stored, and leaves the screen alone', async () => {
    db.failing = true
    store().setTitle('   ')
    const before = store().score
    expect(await store().saveSong(1000)).toBe(false)
    expect(store().songs).toEqual([])
    expect(store().songId).toBeNull()
    expect(store().score).toBe(before)
  })

  it('deletes a song; if it is the one on screen, the music stays but is no longer saved', async () => {
    await store().saveSong(1000)
    const id = store().songId!
    expect(await store().deleteSong(id)).toBe(true)
    expect(store().songs).toEqual([])
    expect(db.rows.size).toBe(0)
    expect(store().songId).toBeNull()
    expect(notes()).toBe(seed)
  })

  it('deleting another song leaves the open one open', async () => {
    await store().saveSong(1000)
    const first = store().songId!
    await store().saveSong(2000, true)
    const second = store().songId!
    await store().deleteSong(first)
    expect(store().songId).toBe(second)
    expect(store().songs.map((s) => s.id)).toEqual([second])
  })

  it('a failed delete changes nothing', async () => {
    await store().saveSong(1000)
    db.failing = true
    expect(await store().deleteSong(store().songId!)).toBe(false)
    expect(store().songs).toHaveLength(1)
    expect(db.rows.size).toBe(1)
  })

  describe('opening a song', () => {
    const setup = async () => {
      store().newSong()
      store().setTitle('Other song')
      store().toggleInputMode()
      store().placeAt(0, 4)
      await store().saveSong(1000)
      const other = store().songId!
      store().openSong(other)
      return other
    }

    it('replaces the music with that song, with a clean slate: no selection, history or note input', async () => {
      await store().saveSong(1000)
      const mary = store().songId!
      store().newSong()
      store().toggleInputMode()
      store().placeAt(0, 2)
      store().select(notes()[0].id)
      store().openSong(mary)
      expect(notes()).toHaveLength(seed.length)
      expect(store().selectedId).toBeNull()
      expect(store().past).toEqual([])
      expect(store().future).toEqual([])
      expect(store().inputMode).toBe(false)
    })

    it('shows it to students at once with Live edits on, and waits to be sent with it off', async () => {
      const other = await setup()
      store().newSong()
      store().setLiveEdits(false)
      store().openSong(other)
      expect(store().published).not.toBe(store().score)
      store().sendChanges()
      expect(store().published).toBe(store().score)
    })

    it('stops the music and takes the new tempo, leaving the metronome and count-in settings alone', async () => {
      store().setBpm(60)
      await store().saveSong(1000)
      const slow = store().songId!
      store().newSong()
      store().setBpm(120)
      store().setMetronomeOptions({ countInBars: 1 })
      store().toggleMetronome()
      store().play(2000)
      store().openSong(slow)
      expect(store().transport.action).toBe('stop')
      expect(store().score.bpm).toBe(60)
      expect(store().metronome).toMatchObject({ on: true, countInBars: 1 })
    })

    it('does nothing for a song that is not in the list', () => {
      const before = store().score
      store().openSong('nope')
      expect(store().score).toBe(before)
    })
  })

  describe('a new song', () => {
    it('is empty and untitled, at the tempo the teacher was using, and not saved yet', () => {
      store().setBpm(80)
      store().newSong()
      expect(notes()).toEqual([])
      expect(store().score).toMatchObject({ title: 'Untitled song', bpm: 80, timeSignature: [4, 4] })
      expect(store().songId).toBeNull()
    })

    it('can be written on straight away', () => {
      store().newSong()
      store().toggleInputMode()
      store().placeAt(0, 2)
      expect(notes()).toHaveLength(1)
    })
  })

  describe('the title', () => {
    it('is part of what students get', () => {
      store().setTitle('Twinkle')
      expect(store().score.title).toBe('Twinkle')
      expect(store().published.title).toBe('Twinkle')
    })

    it('is never longer than a student screen will accept', () => {
      store().setTitle('x'.repeat(500))
      expect(store().score.title).toHaveLength(200)
    })

    it('with Live edits off stays private until sent', () => {
      store().setLiveEdits(false)
      store().setTitle('Private')
      expect(store().published.title).toBe('Mary Had a Little Lamb')
    })

    it('does not stop the music', () => {
      store().play(1000)
      store().setTitle('Renamed')
      expect(store().transport.action).toBe('play')
    })
  })
})
