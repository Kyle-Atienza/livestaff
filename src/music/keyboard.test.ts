import { describe, expect, it } from 'vitest'
import { keyToCommand, repeats, type KeyInfo } from '@/music/keyboard'

const press = (key: string, mods: Partial<KeyInfo> = {}) =>
  keyToCommand({ key, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, ...mods })

describe('keyToCommand', () => {
  it('Delete and Backspace delete', () => {
    expect(press('Delete')).toEqual({ type: 'delete' })
    expect(press('Backspace')).toEqual({ type: 'delete' })
  })

  it('↑ / ↓ change pitch by a step, and by an octave with Shift', () => {
    expect(press('ArrowUp')).toEqual({ type: 'pitch', delta: 1 })
    expect(press('ArrowDown')).toEqual({ type: 'pitch', delta: -1 })
    expect(press('ArrowUp', { shiftKey: true })).toEqual({ type: 'pitch', delta: 7 })
    expect(press('ArrowDown', { shiftKey: true })).toEqual({ type: 'pitch', delta: -7 })
  })

  it('← / → select previous / next, and Shift grows the selection instead', () => {
    expect(press('ArrowLeft')).toEqual({ type: 'select', dir: -1, extend: false })
    expect(press('ArrowRight')).toEqual({ type: 'select', dir: 1, extend: false })
    expect(press('ArrowLeft', { shiftKey: true })).toEqual({ type: 'select', dir: -1, extend: true })
    expect(press('ArrowRight', { shiftKey: true })).toEqual({ type: 'select', dir: 1, extend: true })
  })

  it('Ctrl/Cmd+A selects everything, but not with Shift or Alt', () => {
    expect(press('a', { ctrlKey: true })).toEqual({ type: 'selectAll' })
    expect(press('a', { metaKey: true })).toEqual({ type: 'selectAll' })
    expect(press('A', { metaKey: true })).toEqual({ type: 'selectAll' }) // Caps Lock
    expect(press('a', { ctrlKey: true, shiftKey: true })).toBeNull()
    expect(press('a', { ctrlKey: true, altKey: true })).toBeNull()
    expect(press('a')).toEqual({ type: 'letter', letter: 'A' }) // plain A still writes a note
  })

  it('N toggles note input and R toggles note/rest, in either case', () => {
    expect(press('n')).toEqual({ type: 'toggleInput' })
    expect(press('N')).toEqual({ type: 'toggleInput' })
    expect(press('r')).toEqual({ type: 'toggleEntryRest' })
  })

  it('4 5 6 7 pick eighth, quarter, half, whole', () => {
    expect(press('4')).toEqual({ type: 'duration', dur: 0.5 })
    expect(press('5')).toEqual({ type: 'duration', dur: 1 })
    expect(press('6')).toEqual({ type: 'duration', dur: 2 })
    expect(press('7')).toEqual({ type: 'duration', dur: 4 })
  })

  it('. dots the note and T ties the selection', () => {
    expect(press('.')).toEqual({ type: 'dot' })
    expect(press('t')).toEqual({ type: 'tie' })
    expect(press('T', { shiftKey: true })).toEqual({ type: 'tie' })
  })

  it('S slurs the selection, but Ctrl/Cmd+S is left to the browser', () => {
    expect(press('s')).toEqual({ type: 'slur' })
    expect(press('S', { shiftKey: true })).toEqual({ type: 'slur' })
    expect(press('s', { ctrlKey: true })).toBeNull()
  })

  it('H highlights the selection', () => {
    expect(press('h')).toEqual({ type: 'highlight' })
    expect(press('H', { shiftKey: true })).toEqual({ type: 'highlight' })
    expect(press('h', { ctrlKey: true })).toBeNull()
  })

  it('Enter opens the box for a label above the selected note', () => {
    expect(press('Enter')).toEqual({ type: 'label' })
    expect(press('Enter', { ctrlKey: true })).toBeNull()
  })

  it('0 turns the selection into a rest, or back', () => {
    expect(press('0')).toEqual({ type: 'toggleSelectedRest' })
  })

  it('A–G insert that letter, uppercase or lowercase', () => {
    for (const letter of ['A', 'B', 'C', 'D', 'E', 'F', 'G']) {
      expect(press(letter.toLowerCase())).toEqual({ type: 'letter', letter })
      expect(press(letter, { shiftKey: true })).toEqual({ type: 'letter', letter })
    }
    expect(press('x')).toBeNull()
  })

  it('Ctrl/Cmd+Z undoes and Ctrl/Cmd+Shift+Z redoes', () => {
    expect(press('z', { ctrlKey: true })).toEqual({ type: 'undo' })
    expect(press('z', { metaKey: true })).toEqual({ type: 'undo' })
    expect(press('Z', { metaKey: true, shiftKey: true })).toEqual({ type: 'redo' })
    expect(press('z', { ctrlKey: true, shiftKey: true })).toEqual({ type: 'redo' })
  })

  it('L marks the selected notes as a section to loop (and clears it again)', () => {
    expect(press('l')).toEqual({ type: 'section' })
    expect(press('L')).toEqual({ type: 'section' }) // Caps Lock
    expect(press('l', { ctrlKey: true })).toBeNull() // the browser's address bar
  })

  it('Space plays and Esc backs out', () => {
    expect(press(' ')).toEqual({ type: 'play' })
    expect(press('Escape')).toEqual({ type: 'escape' })
  })

  it('leaves browser shortcuts alone', () => {
    expect(press('r', { metaKey: true })).toBeNull() // reload
    expect(press('s', { ctrlKey: true })).toBeNull() // save
    expect(press('n', { ctrlKey: true })).toBeNull() // new window
    expect(press('4', { altKey: true })).toBeNull()
    expect(press('ArrowLeft', { altKey: true })).toBeNull() // browser back
  })

  it('ignores keys with no shortcut', () => {
    expect(press('Tab')).toBeNull()
    expect(press('8')).toBeNull()
    expect(press('x')).toBeNull()
  })
})

describe('repeats', () => {
  it('lets arrows and delete repeat while held, but not toggles', () => {
    expect(repeats({ type: 'pitch', delta: 1 })).toBe(true)
    expect(repeats({ type: 'select', dir: 1, extend: true })).toBe(true)
    expect(repeats({ type: 'selectAll' })).toBe(false)
    expect(repeats({ type: 'delete' })).toBe(true)
    expect(repeats({ type: 'play' })).toBe(false)
    expect(repeats({ type: 'toggleInput' })).toBe(false)
    expect(repeats({ type: 'undo' })).toBe(false)
  })
})
