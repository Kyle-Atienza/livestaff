import type { Letter } from '@/music/pitch'
import type { Duration } from '@/music/types'
import { useScoreStore } from '@/store/score'

/**
 * Teacher keyboard shortcuts. keyToCommand is a pure lookup (tested); runCommand does the work.
 * The handler is attached to the score area, not to `window`, so typing in other fields is never hijacked.
 */

export type Command =
  | { type: 'delete' }
  | { type: 'pitch'; delta: number }
  | { type: 'select'; dir: 1 | -1; extend: boolean }
  | { type: 'selectAll' }
  | { type: 'toggleInput' }
  | { type: 'toggleEntryRest' }
  | { type: 'duration'; dur: Duration }
  | { type: 'dot' }
  | { type: 'tie' }
  | { type: 'slur' }
  | { type: 'label' }
  | { type: 'highlight' }
  | { type: 'toggleSelectedRest' }
  | { type: 'letter'; letter: Letter }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'play' }
  | { type: 'section' }
  | { type: 'escape' }

export type KeyInfo = {
  key: string
  shiftKey: boolean
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
}

const DURATION_KEYS: Record<string, Duration> = { '4': 0.5, '5': 1, '6': 2, '7': 4 }
const LETTERS: readonly string[] = ['a', 'b', 'c', 'd', 'e', 'f', 'g']

/** Staff steps in one octave. */
const OCTAVE = 7

export function keyToCommand(e: KeyInfo): Command | null {
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key

  // Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z and Ctrl/Cmd+A. Every other Ctrl/Cmd/Alt combination belongs to the browser.
  if ((e.ctrlKey || e.metaKey) && !e.altKey) {
    if (key === 'z') return { type: e.shiftKey ? 'redo' : 'undo' }
    if (key === 'a' && !e.shiftKey) return { type: 'selectAll' }
    return null
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return null

  switch (key) {
    case 'Delete':
    case 'Backspace':
      return { type: 'delete' }
    case 'ArrowUp':
      return { type: 'pitch', delta: e.shiftKey ? OCTAVE : 1 }
    case 'ArrowDown':
      return { type: 'pitch', delta: e.shiftKey ? -OCTAVE : -1 }
    case 'ArrowLeft':
      return { type: 'select', dir: -1, extend: e.shiftKey } // Shift grows the selection instead of moving it
    case 'ArrowRight':
      return { type: 'select', dir: 1, extend: e.shiftKey }
    case 'Escape':
      return { type: 'escape' }
    case 'Enter':
      return { type: 'label' }
    case ' ':
      return { type: 'play' }
    case 'n':
      return { type: 'toggleInput' }
    case 'r':
      return { type: 'toggleEntryRest' }
    case 'l':
      return { type: 'section' }
    case 'h':
      return { type: 'highlight' }
    case '.':
      return { type: 'dot' }
    case 't':
      return { type: 'tie' }
    case 's':
      return { type: 'slur' }
    case '0':
      return e.shiftKey ? null : { type: 'toggleSelectedRest' }
  }

  if (!e.shiftKey && key in DURATION_KEYS) return { type: 'duration', dur: DURATION_KEYS[key] }
  if (LETTERS.includes(key)) return { type: 'letter', letter: key.toUpperCase() as Letter }
  return null
}

/** Holding these keys down should repeat the action; everything else fires once per press. */
export function repeats(command: Command): boolean {
  return command.type === 'pitch' || command.type === 'select' || command.type === 'delete'
}

export function runCommand(command: Command, togglePlay: () => void): void {
  const store = useScoreStore.getState()
  switch (command.type) {
    case 'delete':
      return store.deleteSelected()
    case 'pitch':
      return store.movePitch(command.delta)
    case 'select':
      return store.selectAdjacent(command.dir, command.extend)
    case 'selectAll':
      return store.selectAll()
    case 'toggleInput':
      return store.toggleInputMode()
    case 'toggleEntryRest':
      return store.toggleEntryRest()
    case 'duration':
      return store.pickDuration(command.dur)
    case 'dot':
      return store.toggleDot()
    case 'tie':
      return store.toggleTie()
    case 'slur':
      return store.toggleSlur()
    case 'label':
      return store.openLabelEditor()
    case 'highlight':
      return store.quickHighlight()
    case 'toggleSelectedRest':
      return store.toggleSelectedRest()
    case 'letter':
      return store.insertLetter(command.letter)
    case 'undo':
      return store.undo()
    case 'redo':
      return store.redo()
    case 'play':
      return togglePlay()
    case 'section':
      return store.toggleSection()
    case 'escape':
      return store.escape()
  }
}
