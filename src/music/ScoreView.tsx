import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { fitBarsPerSystem, lineWidthFor, nearestNoteId, stackHeight } from '@/music/geometry'
import type { Highlight } from '@/music/highlights'
import { layoutScore, systemIndexOf } from '@/music/layout'
import { PlayheadLine } from '@/music/PlayheadLine'
import { sectionOfIds, type BeatRange } from '@/music/section'
import { DEFAULT_SIZE, effectiveScale } from '@/music/size'
import { Staff } from '@/music/Staff'
import { chainIds } from '@/music/ties'
import { BARS_PER_SYSTEM, type Duration, type Note } from '@/music/types'
import type { Role } from '@/music/useClockOffset'

/** Width in px of an element, kept up to date as it resizes. 0 until first measured. */
function useElementWidth() {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  return [ref, width] as const
}

const NO_IDS: readonly string[] = []

/** How far (px) the pointer must move with the button down before a press on the music becomes a drag across it. */
const DRAG_THRESHOLD = 6

type ScoreViewProps = {
  notes: Note[]
  playingId?: string | null
  selectedIds?: readonly string[]
  /** Whose screen this is. Given, the playhead line sweeps the staff while the music plays; left out, none is drawn. */
  role?: Role
  /** The stretch of music marked for practice: shown as a band on every line it touches. */
  section?: BeatRange | null
  /** The teacher's highlights: coloured bands behind stretches of the music. */
  highlights?: readonly Highlight[]
  /** Teacher only: while writing notes, what a click writes. Null/omitted = not writing. */
  entry?: { rest: boolean; dur: Duration } | null
  onPlace?: (index: number, step: number) => void
  onSelect?: (id: string | null, extend: boolean) => void
  /** Teacher: a highlight was clicked: select everything it covers. */
  onSelectRange?: (range: BeatRange) => void
  /**
   * Student screen: draw the staff bigger (more on wide screens, and as the student chooses with `size`) and let the
   * music wrap to fewer bars per line when there is not room for 4. The teacher's view is always 4 bars a line.
   */
  enlarge?: boolean
  /** Student screen: the size the student picked, as a multiple of the screen's own (1 = 100%). See music/size.ts. */
  size?: number
  /** Student screen: letter-name circles under the notes. */
  showNames?: boolean
  /** Student screen: the note to flag as "New!". */
  newNoteId?: string | null
  /** Student screen: scroll to the staff line that is playing. */
  follow?: boolean
}

/** The whole score: lays the notes out into systems and draws one Staff per line. */
export function ScoreView({
  notes,
  playingId = null,
  selectedIds,
  role,
  section = null,
  highlights,
  entry,
  onPlace,
  onSelect,
  onSelectRange,
  enlarge = false,
  size = DEFAULT_SIZE,
  showNames = false,
  newNoteId = null,
  follow = false,
}: ScoreViewProps) {
  const [ref, width] = useElementWidth()
  const scale = enlarge ? effectiveScale(size, width) : 1
  // Enlarging is a CSS transform, so everything is laid out in "staff units": the width the screen has once scaled down.
  const unitWidth = enlarge ? Math.floor(width / scale) : width
  const capacity = enlarge ? fitBarsPerSystem(unitWidth) : BARS_PER_SYSTEM
  const drawWidth = enlarge ? lineWidthFor(unitWidth, capacity) : width
  const layout = useMemo(() => layoutScore(notes, capacity), [notes, capacity])

  // A run of two or more selected notes gets a faint band behind it, like selected text (one note is already blue).
  const selection = useMemo(
    () => (selectedIds !== undefined && selectedIds.length > 1 ? sectionOfIds(notes, selectedIds) : null),
    [notes, selectedIds],
  )

  // Dragging across the music selects the notes it passes over, like dragging across text. Not while writing notes: there a click places one.
  const canDrag = onSelect !== undefined && !entry
  const justDragged = useRef(false)
  const stopDrag = useRef<(() => void) | null>(null)
  useEffect(() => () => stopDrag.current?.(), [])

  /** The note nearest to a point on the screen: on the line under it (or the closest line above or below), then the closest along it. */
  const noteNear = (clientX: number, clientY: number): string | null => {
    const rows = Array.from(ref.current?.querySelectorAll<HTMLElement>('[data-system]') ?? [])
    const row = rows.find((candidate) => clientY <= candidate.getBoundingClientRect().bottom) ?? rows[rows.length - 1]
    if (row === undefined) return null
    return nearestNoteId(layout.systems, drawWidth, Number(row.dataset.system), clientX - row.getBoundingClientRect().left)
  }

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    // Shift+click has its own meaning (grow the selection), and only the main button of the main pointer drags.
    if (!canDrag || e.button !== 0 || !e.isPrimary || e.shiftKey) return
    const part = e.target instanceof Element ? e.target.closest('[data-note-id], [data-part-of]') : null
    const anchor = part?.getAttribute('data-note-id') ?? part?.getAttribute('data-part-of') ?? noteNear(e.clientX, e.clientY)
    if (anchor === null) return

    stopDrag.current?.()
    const start = { x: e.clientX, y: e.clientY }
    let dragging = false
    let last = anchor
    const move = (event: PointerEvent) => {
      if (!dragging) {
        if (Math.hypot(event.clientX - start.x, event.clientY - start.y) < DRAG_THRESHOLD) return
        dragging = true
        onSelect(anchor, false) // from here it is a selection, starting at the note that was pressed
      }
      const id = noteNear(event.clientX, event.clientY)
      if (id !== null && id !== last) {
        last = id
        onSelect(id, true)
      }
    }
    const end = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      stopDrag.current = null
      if (dragging) {
        // The click that follows the button coming up is the end of the drag, not a click on the staff: it must not deselect.
        justDragged.current = true
        setTimeout(() => {
          justDragged.current = false
        }, 0)
      }
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
    stopDrag.current = end
  }

  // A run of tied notes is one sound: all of them light up while it sounds.
  const playingIds = useMemo(() => (playingId === null ? NO_IDS : chainIds(notes, playingId)), [notes, playingId])

  // Keep the playing line on screen. Only when it moves to another line, not on every note.
  const playingSystem = playingId === null ? -1 : systemIndexOf(layout.systems, playingId)
  useEffect(() => {
    if (!follow || playingSystem < 0) return
    ref.current?.querySelector(`[data-system="${playingSystem}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [follow, playingSystem, ref])

  // A note the teacher just changed may be off screen: bring its line into view so the "New!" badge is seen.
  const changedSystem = newNoteId === null ? -1 : systemIndexOf(layout.systems, newNoteId)
  useEffect(() => {
    if (!follow || changedSystem < 0) return
    ref.current?.querySelector(`[data-system="${changedSystem}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [follow, changedSystem, newNoteId, ref])

  return (
    // select-none: Shift+click must pick notes, not highlight the page's text between two clicks.
    <div
      ref={ref}
      className="w-full select-none"
      onPointerDown={handlePointerDown}
      onClickCapture={(e) => {
        if (justDragged.current) {
          justDragged.current = false
          e.stopPropagation()
        }
      }}
      style={{
        // A transform does not change layout, so the box is given the scaled height by hand.
        ...(enlarge ? { height: stackHeight(layout.systems.length, showNames) * scale } : {}),
        // On a touch screen a sideways drag selects, while a vertical one still scrolls the page.
        ...(canDrag ? { touchAction: 'pan-y' } : {}),
      }}
    >
      <div
        className="relative flex flex-col gap-2"
        style={
          enlarge
            ? {
                width: drawWidth,
                transform: `scale(${scale})`,
                transformOrigin: 'top left',
                // A line that is narrower than the screen (a small size) sits in the middle.
                marginLeft: Math.max(0, Math.floor((width - drawWidth * scale) / 2)),
              }
            : undefined
        }
      >
        {layout.systems.map((system) => (
          <div key={system.index} data-system={system.index}>
            <Staff
              system={system}
              width={drawWidth}
              playingIds={playingIds}
              selectedIds={selectedIds}
              section={section}
              highlights={highlights}
              selection={selection}
              onSelectRange={onSelectRange}
              entry={entry}
              onPlace={onPlace}
              onSelect={onSelect}
              showNames={showNames}
              newNoteId={newNoteId}
              showBarNumber={enlarge}
            />
          </div>
        ))}
        {role !== undefined && (
          <PlayheadLine role={role} notes={notes} systems={layout.systems} width={drawWidth} showNames={showNames} />
        )}
      </div>
    </div>
  )
}
