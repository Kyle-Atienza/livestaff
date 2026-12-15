import { create } from 'zustand'
import {
  adjacentId,
  deleteNotes,
  insertLetter,
  placeAt,
  setDuration,
  setLabel,
  shiftPitches,
  toggleRests,
  toggleSlurs,
  toggleTies,
  type EditResult,
} from '@/music/edit'
import { isDotted, withDot } from '@/music/duration'
import {
  MAX_HIGHLIGHTS,
  eraseHighlight,
  highlightAction,
  highlightsSurvive,
  paintHighlight,
  type HighlightColor,
} from '@/music/highlights'
import { newId } from '@/music/id'
import { DEFAULT_METRONOME, beatMs, countInBeats, type MetronomeState } from '@/music/metronome'
import type { Letter } from '@/music/pitch'
import { STOPPED, type TransportState } from '@/music/playhead'
import { maryHadALittleLamb } from '@/music/seed'
import { sameRange, sectionOfIds, sectionSurvives, type BeatRange } from '@/music/section'
import { allRange, idsInBeats, rangeIds, selectionAfterEdit } from '@/music/selection'
import { deleteSongRow, saveSongRow } from '@/lib/songsDb'
import { removeSong, sameScore, songTitle, upsertSong, type SavedSong } from '@/music/songs'
import { MAX_BPM, MIN_BPM, type Duration, type Note, type Score } from '@/music/types'
import { MAX_TITLE_LENGTH } from '@/music/validate'
import { DEFAULT_VOICE, type Voice } from '@/music/voice'
import { LEAD_MS } from '@/realtime/clock'
import type { DisplayMessage } from '@/realtime/messages'
import type { Student } from '@/realtime/presence'

/**
 * The one source of truth, for the teacher and for a student's screen.
 * Teacher: edits go through the pure functions in music/edit.ts; this store adds selection, input mode,
 * undo/redo, the class settings, and what is playing. The realtime layer broadcasts `published`, `display`,
 * `metronome` and `transport`. Student: the same fields are filled in from incoming messages instead (`receive…`).
 */

const MAX_HISTORY = 200

/** The same transport, stopped: or the very same object if it was not playing, so nothing is sent for no reason. */
const stopped = (transport: TransportState): TransportState =>
  transport.action === 'play' ? { ...transport, action: 'stop' } : transport

/** What undo/redo restores. Mode, tempo and the notice are not undoable. */
type Snapshot = { notes: Note[]; anchorId: string | null; selectedId: string | null }

/**
 * Where the teacher's saved songs are: not there yet (`loading`: checking who is signed in, or fetching them), nobody is
 * signed in, there is no Supabase to keep them in, they could not be fetched, or they are here and can be changed.
 */
export type SongsStatus = 'unconfigured' | 'signed-out' | 'loading' | 'ready' | 'error'

type ScoreState = {
  /** The teacher's working score. On a student's screen it is whatever the teacher last sent. */
  score: Score
  /** What students have. Follows `score` straight away while Live edits is on; "Send changes" catches it up when off. */
  published: Score
  /**
   * The selection is the run of notes from `anchorId` to `selectedId` (see music/selection.ts).
   * `selectedId` is the end that Shift+click and Shift+←/→ move, and the one arrow keys move from.
   * Both are null with nothing selected, and equal with a single note selected.
   */
  anchorId: string | null
  selectedId: string | null

  /** Note input: clicking the staff writes notes. */
  inputMode: boolean
  /** What note input writes. */
  entryRest: boolean
  entryDur: Duration

  /** Why the last action did nothing ("won't fit…"). Cleared by the next action. */
  notice: string | null
  /** The box for writing a label above the selected note is open. */
  labelEditorOpen: boolean

  past: Snapshot[]
  future: Snapshot[]

  // Class settings (teacher). Students never change them: they receive them.
  /** Off: the teacher edits privately and pushes the changes with "Send N changes". */
  liveEdits: boolean
  display: DisplayMessage
  /** Whether students hear the music when the teacher plays it. */
  hearPlayback: boolean
  loop: boolean
  /** The instrument the music is played on, on every device. */
  voice: Voice
  metronome: MetronomeState
  transport: TransportState
  /** Teacher: who is connected. */
  students: Student[]
  /** Student: teacher's clock minus this device's clock, in ms. Null until measured. */
  clockOffset: number | null
  /** Sound is unlocked (the browser let us start audio after a tap). */
  audioReady: boolean

  /** Teacher: the songs saved in their account (newest first), and which one is open (null: not saved yet). */
  songs: SavedSong[]
  songId: string | null
  songsStatus: SongsStatus

  setLiveEdits: (on: boolean) => void
  /** Give students the teacher's current score. */
  sendChanges: () => void
  setShowNoteNames: (on: boolean) => void
  setFollowMusic: (on: boolean) => void
  setHearPlayback: (on: boolean) => void
  setLoop: (on: boolean) => void
  setVoice: (voice: Voice) => void
  /** Mark the selected notes as the section to practise (turns Loop on), replace it with a new selection, or clear it. */
  toggleSection: () => void
  clearSection: () => void
  /**
   * Highlight the selected notes with a colour (picking the colour they already have takes it off again), or with `null` take
   * the colour off them. Highlights are temporary: not part of the song, not in the undo history, gone when another song opens.
   */
  highlightSelection: (color: HighlightColor | null) => void
  /** The colour the Highlight button and "H" use: the one picked last (yellow to begin with). */
  highlightColor: HighlightColor
  /** Highlight button / "H": highlight the selected notes in `highlightColor` (again: take it off), in one go like a word processor's highlighter. */
  quickHighlight: () => void
  clearHighlights: () => void
  /** The tempo of the music (and so of the metronome, which clicks along with it). Music that is playing stops: it was planned at the old tempo. */
  setBpm: (bpm: number) => void
  /** The metronome is a click track for the music: it only sounds while the music plays. Turning it on or off takes effect at once. */
  toggleMetronome: () => void
  setMetronomeOptions: (options: Partial<MetronomeState>) => void
  /**
   * Play the score (or the marked section) for everyone, starting a moment from `now` so every device can be ready.
   * With a count-in, the clicks start then and the music follows after them.
   */
  play: (now: number) => void
  stopPlaying: () => void

  // Songs (teacher). `now` is the teacher's clock.
  setTitle: (title: string) => void
  /** The songs came back from the account: show them. If the score on screen is one of them (the default one is a starter), it counts as that song, saved. */
  setLibrary: (songs: SavedSong[]) => void
  setSongsStatus: (status: SongsStatus) => void
  /** Signed out: no songs to show, and what is on screen is no longer anyone's saved song. */
  clearLibrary: () => void
  /** Save the open song (or save it for the first time). With `asCopy`, as a new song next to it. False if it could not be stored. */
  saveSong: (now: number, asCopy?: boolean) => Promise<boolean>
  /** Replace what is on screen with a saved song. Anything not saved is lost, so the caller asks first. */
  openSong: (id: string) => void
  /** Replace what is on screen with an empty song. */
  newSong: () => void
  /** Delete a saved song. The one on screen stays (it is just not saved any more). False if it could not be deleted. */
  deleteSong: (id: string) => Promise<boolean>
  setStudents: (students: Student[]) => void
  setClockOffset: (offset: number | null) => void
  setAudioReady: (ready: boolean) => void

  // Student: what the teacher sent
  receiveDisplay: (display: DisplayMessage) => void
  receiveMetronome: (metronome: MetronomeState) => void
  receiveTransport: (transport: TransportState) => void

  // Mode
  toggleInputMode: () => void
  setEntryRest: (rest: boolean) => void
  toggleEntryRest: () => void
  /** Duration button / 4 5 6 7: sets the input length, or changes the selected note when not inputting. While writing, a dot already on stays on. */
  pickDuration: (dur: Duration) => void
  /** Dot button / ".": adds or takes away the dot, on the length being written or on the selected note. */
  toggleDot: () => void
  /** Esc: leave note input, otherwise deselect. */
  escape: () => void

  /** Student side: a score arrived from the teacher. Replaces everything; there is no editing or history here. */
  receiveScore: (score: Score) => void

  // Selection
  /** Click a note (null = empty staff). With `extend` (Shift+click) the selection grows from where it started. */
  select: (id: string | null, extend?: boolean) => void
  /** ← / →. With `extend` (Shift) the selection grows by one note instead of moving. */
  selectAdjacent: (dir: 1 | -1, extend?: boolean) => void
  /** Ctrl/Cmd+A. */
  selectAll: () => void
  /** Select every note of a stretch of beats (clicking a highlight selects what it covers). */
  selectRange: (range: BeatRange) => void

  // Edits (undoable). Delete, pitch and rest act on every selected note.
  /** Click in note input: write the current entry at this slot, at this pitch. */
  placeAt: (index: number, step: number) => void
  insertLetter: (letter: Letter) => void
  deleteSelected: () => void
  movePitch: (delta: number) => void
  toggleSelectedRest: () => void
  /** Tie button / "T": tie the selected notes together, or untie them if they already are. */
  toggleTie: () => void
  /** Slur button / "S": slur the selected notes (any pitches) together, or take the slur away if they already are. */
  toggleSlur: () => void
  /** Label button / Enter: open the box for the label of the selected note (it needs exactly one). */
  openLabelEditor: () => void
  closeLabelEditor: () => void
  /** Write the selected note's label (an empty one takes it away) and close the box. Undoable: the label is part of the song. */
  setLabel: (text: string) => void

  undo: () => void
  redo: () => void
}

export const useScoreStore = create<ScoreState>()((set, get) => {
  /**
   * A changed score: students get it at once while Live edits is on. Changing the notes also stops the music, which was
   * planned from the old ones, and drops the marked section if the edit moved the beats it covers (see music/section.ts).
   */
  const withNotes = (state: ScoreState, notes: Note[]) => {
    const score = { ...state.score, notes }
    const { section, highlights } = state.display
    const sectionMoved = section !== null && !sectionSurvives(state.score.notes, notes, section)
    // Highlights stay on the notes they were on, like the section: the ones whose beats an edit moved are dropped.
    const keptHighlights = highlightsSurvive(state.score.notes, notes, highlights)
    return {
      score,
      ...(state.liveEdits ? { published: score } : {}),
      transport: stopped(state.transport),
      ...(sectionMoved || keptHighlights !== highlights
        ? { display: { ...state.display, ...(sectionMoved ? { section: null } : {}), highlights: keptHighlights } }
        : {}),
    }
  }

  /** What changes when a whole different song takes the screen: no selection or history, nothing playing, no section or highlights. */
  const withSong = (state: ScoreState, score: Score, songId: string | null) => ({
    score,
    ...(state.liveEdits ? { published: score } : {}),
    songId,
    anchorId: null,
    selectedId: null,
    inputMode: false,
    notice: null,
    past: [],
    future: [],
    transport: stopped(state.transport),
    display: { ...state.display, section: null, highlights: [] },
    labelEditorOpen: false,
  })


  /** Apply an edit result: on success push history; on refusal just show its notice. */
  const apply = (result: EditResult) =>
    set((state) => {
      if (!result.ok) return { notice: result.notice }
      const { anchorId, focusId } = selectionAfterEdit(
        state.score.notes,
        result.notes,
        { anchorId: state.anchorId, focusId: state.selectedId },
        result.selectedId,
      )
      return {
        ...withNotes(state, result.notes),
        anchorId,
        selectedId: focusId,
        past: [
          ...state.past,
          { notes: state.score.notes, anchorId: state.anchorId, selectedId: state.selectedId },
        ].slice(-MAX_HISTORY),
        future: [],
        notice: null,
      }
    })

  /** Ids of the selected notes, in score order. */
  const selectedIds = () => {
    const { score, anchorId, selectedId } = get()
    return rangeIds(score.notes, anchorId, selectedId)
  }

  return {
    score: maryHadALittleLamb, // development seed
    published: maryHadALittleLamb,
    anchorId: null,
    selectedId: null,
    inputMode: false,
    entryRest: false,
    entryDur: 1,
    notice: null,
    labelEditorOpen: false,
    past: [],
    future: [],

    highlightColor: 'yellow',
    liveEdits: true,
    display: { showNoteNames: false, followMusic: true, section: null, highlights: [] },
    hearPlayback: true,
    loop: false,
    voice: DEFAULT_VOICE,
    metronome: DEFAULT_METRONOME,
    transport: { ...STOPPED, bpm: maryHadALittleLamb.bpm },
    students: [],
    clockOffset: null,
    audioReady: false,
    songs: [],
    songId: null,
    songsStatus: 'loading',

    setLiveEdits: (on) => set((s) => ({ liveEdits: on, ...(on ? { published: s.score } : {}) })),
    sendChanges: () => set((s) => ({ published: s.score })),
    setShowNoteNames: (on) => set((s) => ({ display: { ...s.display, showNoteNames: on } })),
    setFollowMusic: (on) => set((s) => ({ display: { ...s.display, followMusic: on } })),
    setHearPlayback: (on) =>
      set((s) => ({ hearPlayback: on, ...(s.transport.action === 'play' ? { transport: { ...s.transport, sound: on } } : {}) })),
    setLoop: (on) =>
      set((s) => ({ loop: on, ...(s.transport.action === 'play' ? { transport: { ...s.transport, loop: on } } : {}) })),
    setVoice: (voice) =>
      set((s) => ({ voice, ...(s.transport.action === 'play' ? { transport: { ...s.transport, voice } } : {}) })),

    toggleSection: () =>
      set((s) => {
        const { section } = s.display
        const selection = sectionOfIds(s.score.notes, rangeIds(s.score.notes, s.anchorId, s.selectedId))
        // Pressing it again (or with nothing selected) clears the section; with a different selection it moves there.
        if (section !== null && (selection === null || sameRange(selection, section))) {
          return { display: { ...s.display, section: null }, transport: stopped(s.transport), notice: null }
        }
        if (selection === null) return { notice: 'Select the notes to practise first: click one, then Shift+click another.' }
        // Marking a section is asking to go round it, so Loop comes on (it can still be turned off to play it once).
        return { display: { ...s.display, section: selection }, loop: true, transport: stopped(s.transport), notice: null }
      }),
    clearSection: () =>
      set((s) =>
        s.display.section === null ? {} : { display: { ...s.display, section: null }, transport: stopped(s.transport) },
      ),

    highlightSelection: (color) =>
      set((s) => {
        const range = sectionOfIds(s.score.notes, rangeIds(s.score.notes, s.anchorId, s.selectedId))
        if (range === null) return { notice: 'Select the notes to highlight first: click one, then Shift+click another, or drag across them.' }
        const { highlights } = s.display
        const next =
          color === null || highlightAction(highlights, range, color) === 'clear'
            ? eraseHighlight(highlights, range)
            : paintHighlight(highlights, range, color)
        if (next.length > MAX_HIGHLIGHTS) return { notice: 'There are too many highlights: clear some first.' }
        // The colour just used is the one the button uses next time (taking colour off does not change it).
        return { display: { ...s.display, highlights: next }, ...(color !== null ? { highlightColor: color } : {}), notice: null }
      }),
    quickHighlight: () => get().highlightSelection(get().highlightColor),
    clearHighlights: () =>
      set((s) => (s.display.highlights.length === 0 ? {} : { display: { ...s.display, highlights: [] }, notice: null })),

    setBpm: (value) =>
      set((s) => {
        const bpm = Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(value)))
        if (bpm === s.score.bpm) return {}
        const score = { ...s.score, bpm }
        // Music already playing was planned at the old tempo (and the clicks with it), so it stops.
        return { score, ...(s.liveEdits ? { published: score } : {}), transport: stopped(s.transport) }
      }),

    toggleMetronome: () => set((s) => ({ metronome: { ...s.metronome, on: !s.metronome.on } })),
    setMetronomeOptions: (options) =>
      set((s) => {
        const next = { ...s.metronome, ...options }
        const same = (Object.keys(next) as (keyof MetronomeState)[]).every((key) => next[key] === s.metronome[key])
        return same ? s : { metronome: next }
      }),

    play: (now) =>
      set((s) => {
        const countIn = countInBeats(s.metronome)
        return {
          transport: {
            action: 'play',
            // The count-in comes first: the clicks start LEAD_MS from now, and the music `countIn` beats after them.
            startAt: now + LEAD_MS + countIn * beatMs(s.score.bpm),
            bpm: s.score.bpm,
            loop: s.loop,
            sound: s.hearPlayback,
            section: s.display.section,
            voice: s.voice,
            countIn,
          },
        }
      }),
    stopPlaying: () => set((s) => ({ transport: stopped(s.transport) })),

    setTitle: (title) =>
      set((s) => {
        const score = { ...s.score, title: title.slice(0, MAX_TITLE_LENGTH) }
        return { score, ...(s.liveEdits ? { published: score } : {}) }
      }),

    setLibrary: (songs) =>
      set((s) => ({
        songs,
        songsStatus: 'ready',
        // The screen opens on the default score: when the library holds exactly that (it is a starter), it counts as saved,
        // so the first song opened does not warn about "unsaved work" the teacher never wrote.
        songId:
          s.songId !== null && songs.some((song) => song.id === s.songId)
            ? s.songId
            : (songs.find((song) => sameScore(song.score, s.score))?.id ?? null),
      })),
    setSongsStatus: (songsStatus) => set({ songsStatus }),
    clearLibrary: () => set({ songs: [], songId: null, songsStatus: 'signed-out' }),

    saveSong: async (now, asCopy = false) => {
      const { score, songId, songsStatus } = get()
      if (songsStatus !== 'ready') return false
      const isCopy = asCopy && songId !== null
      const id = songId === null || isCopy ? newId() : songId
      // A copy gets its own name, so the list does not show two songs with the same title.
      const title = isCopy ? songTitle(`${songTitle(score.title)} (copy)`) : songTitle(score.title)
      const saved: Score = title === score.title ? score : { ...score, title }
      const song: SavedSong = { id, savedAt: now, score: saved }
      if (!(await saveSongRow(song))) return false
      // The teacher may have gone on writing while it was being stored: that newer music stays on screen (and shows as
      // unsaved). Only when nothing changed does the title on screen become the saved one (tidied up, or "… (copy)").
      set((s) => ({
        songs: upsertSong(s.songs, song),
        songId: id,
        ...(s.score === score ? { score: saved, ...(s.liveEdits ? { published: saved } : {}) } : {}),
      }))
      return true
    },

    openSong: (id) => {
      const song = get().songs.find((candidate) => candidate.id === id)
      if (song) set((s) => withSong(s, song.score, song.id))
    },

    newSong: () => set((s) => withSong(s, { title: songTitle(''), timeSignature: [4, 4], bpm: s.score.bpm, notes: [] }, null)),

    deleteSong: async (id) => {
      if (!(await deleteSongRow(id))) return false
      set((s) => ({ songs: removeSong(s.songs, id), ...(s.songId === id ? { songId: null } : {}) }))
      return true
    },

    setStudents: (students) => set({ students }),
    setClockOffset: (clockOffset) => set({ clockOffset }),
    setAudioReady: (audioReady) => set({ audioReady }),

    receiveDisplay: (display) => set({ display }),
    receiveMetronome: (metronome) => set({ metronome }),
    receiveTransport: (transport) => set({ transport }),

    receiveScore: (score) =>
      set({ score, published: score, anchorId: null, selectedId: null, past: [], future: [], inputMode: false, notice: null }),

    toggleInputMode: () => set((s) => ({ inputMode: !s.inputMode, notice: null })),
    setEntryRest: (rest) => set({ entryRest: rest, notice: null }),
    toggleEntryRest: () => set((s) => ({ entryRest: !s.entryRest, notice: null })),

    pickDuration: (dur) => {
      const { inputMode, entryDur } = get()
      const ids = selectedIds()
      // While writing, the dot stays on when the length changes (a dotted quarter, then "6": a dotted half) if the new length can take one.
      set({ entryDur: inputMode ? (withDot(dur, isDotted(entryDur)) ?? dur) : dur, notice: null })
      if (inputMode) return
      if (ids.length > 1) {
        // Longer notes swallow the ones after them, which would eat the rest of the selection.
        set({ notice: 'Lengths change one note at a time: select a single note first.' })
      } else if (ids.length === 1) {
        apply(setDuration(get().score.notes, ids[0], dur, newId))
      } else {
        set({ inputMode: true }) // picking a length with nothing selected starts note input
      }
    },

    toggleDot: () => {
      const { inputMode, entryDur, score } = get()
      const ids = selectedIds()
      if (!inputMode && ids.length > 1) {
        set({ notice: 'Lengths change one note at a time: select a single note first.' })
        return
      }
      const editing = !inputMode && ids.length === 1 ? score.notes.find((note) => note.id === ids[0]) : undefined
      const current = editing?.dur ?? entryDur
      const next = withDot(current, !isDotted(current))
      if (next === null) {
        set({ notice: 'Only quarter and half notes can be dotted: a dotted eighth needs sixteenth notes, and a dotted whole is longer than a bar.' })
        return
      }
      set({ entryDur: next, notice: null })
      if (editing) apply(setDuration(score.notes, editing.id, next, newId))
      else set({ inputMode: true }) // like picking a length with nothing selected: dotting starts note input
    },

    escape: () =>
      set((s) =>
        s.inputMode ? { inputMode: false, notice: null } : { anchorId: null, selectedId: null, notice: null },
      ),

    select: (id, extend = false) =>
      set((s) => {
        if (id === null) return extend ? {} : { anchorId: null, selectedId: null, notice: null } // a Shift slip off a note keeps the selection
        return { anchorId: extend && s.anchorId !== null ? s.anchorId : id, selectedId: id, notice: null }
      }),

    selectAdjacent: (dir, extend = false) =>
      set((s) => {
        const id = adjacentId(s.score.notes, s.selectedId, dir)
        if (id === null) return {}
        return { anchorId: extend && s.anchorId !== null ? s.anchorId : id, selectedId: id, notice: null }
      }),

    selectAll: () => {
      const all = allRange(get().score.notes)
      // Leaves note input: the next key is meant for the selection, not for the entry length.
      if (all) set({ anchorId: all.anchorId, selectedId: all.focusId, inputMode: false, notice: null })
    },

    selectRange: (range) => {
      const ids = idsInBeats(get().score.notes, range)
      if (ids.length > 0) set({ anchorId: ids[0], selectedId: ids[ids.length - 1], notice: null })
    },

    placeAt: (index, step) => {
      const { score, entryRest, entryDur } = get()
      apply(placeAt(score.notes, index, { rest: entryRest, step, dur: entryDur }, newId))
    },

    insertLetter: (letter) => {
      const { score, entryDur } = get()
      const ids = selectedIds()
      // With a run selected, the new note goes after its last note.
      apply(insertLetter(score.notes, ids.length > 0 ? ids[ids.length - 1] : null, letter, entryDur, newId))
    },

    deleteSelected: () => {
      const ids = selectedIds()
      if (ids.length > 0) apply(deleteNotes(get().score.notes, ids))
    },

    movePitch: (delta) => {
      const ids = selectedIds()
      if (ids.length > 0) apply(shiftPitches(get().score.notes, ids, delta))
    },

    toggleSelectedRest: () => {
      const ids = selectedIds()
      if (ids.length > 0) apply(toggleRests(get().score.notes, ids))
    },

    toggleTie: () => apply(toggleTies(get().score.notes, selectedIds())),

    toggleSlur: () => apply(toggleSlurs(get().score.notes, selectedIds())),

    openLabelEditor: () => {
      if (selectedIds().length === 1) set({ labelEditorOpen: true, notice: null })
      else set({ notice: 'Select one note to write a label above it.' })
    },
    closeLabelEditor: () => set({ labelEditorOpen: false }),
    setLabel: (text) => {
      const ids = selectedIds()
      set({ labelEditorOpen: false })
      if (ids.length === 1) apply(setLabel(get().score.notes, ids[0], text))
    },

    undo: () =>
      set((state) => {
        const previous = state.past[state.past.length - 1]
        if (!previous) return {}
        return {
          ...withNotes(state, previous.notes),
          anchorId: previous.anchorId,
          selectedId: previous.selectedId,
          past: state.past.slice(0, -1),
          future: [...state.future, { notes: state.score.notes, anchorId: state.anchorId, selectedId: state.selectedId }],
          notice: null,
        }
      }),

    redo: () =>
      set((state) => {
        const next = state.future[state.future.length - 1]
        if (!next) return {}
        return {
          ...withNotes(state, next.notes),
          anchorId: next.anchorId,
          selectedId: next.selectedId,
          past: [...state.past, { notes: state.score.notes, anchorId: state.anchorId, selectedId: state.selectedId }],
          future: state.future.slice(0, -1),
          notice: null,
        }
      }),
  }
})
