import { useEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent } from 'react'
import { BarlineType, Beam, Curve, Dot, ModifierContext, Renderer, Stave, StaveNote, StaveTie, Stem, TickContext } from 'vexflow/bravura'
import { HIGHLIGHT_BAND } from '@/components/highlightStyles'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { isDotted } from '@/music/duration'
import { fitsInBar } from '@/music/edit'
import {
  HEAD_WIDTH,
  LABEL_HEIGHT,
  LABEL_TOP,
  PLAYHEAD_HEIGHT,
  PLAYHEAD_TOP,
  SYSTEM_HEIGHT,
  beatToX,
  hitTest,
  labelWidths,
  nameCircleSize,
  notePositions,
  sectionSpan,
  stepToY,
  systemBars,
  systemHeight,
  type Hit,
} from '@/music/geometry'
import type { Highlight } from '@/music/highlights'
import type { System } from '@/music/layout'
import { isStemUp, stepToPitch } from '@/music/pitch'
import type { BeatRange } from '@/music/section'
import type { Duration, Note } from '@/music/types'

/**
 * Draws ONE system (staff line, up to 4 bars) with VexFlow. Used by the teacher and the student.
 * We own the data; VexFlow only draws it. With the teacher's props it is also interactive:
 * it shows the ghost note while writing and reports clicks. Without them it is read-only.
 */

type Ctx = ReturnType<Renderer['getContext']>

/** Marks a piece of a note that is drawn outside the note's own group (a beamed stem, a tie): its value is the note's id. */
const PART_OF = 'data-part-of'

/** VexFlow's names for the lengths; a trailing d is a dot (the Dot itself is added in toStaveNote). */
const VEX_DURATION: Record<Duration, string> = { 0.5: '8', 1: 'q', 1.5: 'qd', 2: 'h', 3: 'hd', 4: 'w' }

/** The note's own look comes from VexFlow; the selected and playing notes are recoloured with these. */
const MARK_STYLES = [
  '[&_[data-mark=selected]]:fill-primary [&_[data-mark=selected]]:stroke-primary [&_[data-mark=selected]_path]:stroke-primary',
  '[&_[data-mark=playing]]:fill-playing [&_[data-mark=playing]]:stroke-playing [&_[data-mark=playing]_path]:stroke-playing',
].join(' ')

type NoteLook = Pick<Note, 'rest' | 'step' | 'dur'>

function toStaveNote({ rest, step, dur }: NoteLook): StaveNote {
  const duration = VEX_DURATION[dur] + (rest ? 'r' : '')
  const staveNote = rest
    ? new StaveNote({ keys: ['b/4'], duration, clef: 'treble' })
    : new StaveNote({
        keys: [stepToPitch(step).vexKey],
        duration,
        clef: 'treble',
        stemDirection: isStemUp(step) ? Stem.UP : Stem.DOWN,
      })
  if (isDotted(dur)) Dot.buildAndAttach([staveNote], { all: true })
  return staveNote
}

/** Put a note's left edge at x. We space notes by time ourselves instead of letting VexFlow's formatter do it. */
function positionNote(ctx: Ctx, stave: Stave, staveNote: StaveNote, x: number) {
  staveNote.setStave(stave)
  // A dot needs its modifier context to be placed (on a line, it moves up into the space above).
  const modifierContext = new ModifierContext()
  staveNote.addToModifierContext(modifierContext)
  modifierContext.preFormat()
  const tickContext = new TickContext()
  tickContext.addTickable(staveNote).preFormat().setX(0)
  tickContext.setX(x - staveNote.getAbsoluteX())
  staveNote.setContext(ctx)
}

/** VexFlow takes plain colour strings, so read the theme tokens from CSS instead of hard-coding them. */
const themeColor = (el: Element, token: string) => getComputedStyle(el).getPropertyValue(token).trim()

function drawSystem(host: HTMLElement, system: System, width: number) {
  const ink = themeColor(host, '--foreground')

  const renderer = new Renderer(host as HTMLDivElement, Renderer.Backends.SVG)
  renderer.resize(width, SYSTEM_HEIGHT)
  const ctx = renderer.getContext()
  if (ink) {
    ctx.setFillStyle(ink)
    ctx.setStrokeStyle(ink)
  }

  const rects = systemBars(width, system.index, system.bars.length, system.capacity)
  /** Every note of the line as drawn, in order, so ties can be drawn between neighbours (even across bar lines) afterwards. */
  const drawn: { note: Note; tiedIn: boolean; slurredIn: boolean; staveNote: StaveNote }[] = []

  system.bars.forEach((bar, i) => {
    const rect = rects[i]
    const stave = new Stave(rect.x, 0, rect.width)
    if (i === 0) {
      stave.addClef('treble')
      if (system.index === 0) stave.addTimeSignature('4/4')
    } else {
      stave.setBegBarType(BarlineType.NONE) // the previous bar's end line is already there
    }
    stave.setContext(ctx).draw()

    // An empty bar is left blank on purpose: it is the room to keep writing.
    if (bar.notes.length === 0) return

    const staveNotes = bar.notes.map(({ note }) => toStaveNote(note))
    staveNotes.forEach((staveNote, k) => {
      positionNote(ctx, stave, staveNote, beatToX(rect, bar.notes[k].beatInBar))
    })
    // The beams are made BEFORE the notes are drawn: making one attaches it to its notes, and a note that has a beam
    // leaves out its own flag. Made afterwards, every beamed eighth would be drawn with a flag as well as the beam.
    const beams = Beam.generateBeams(staveNotes, { maintainStemDirections: true })

    staveNotes.forEach((staveNote, k) => {
      staveNote.draw()
      // Tag the note's SVG group with our id so it can be found again (colouring, clicking) without a redraw.
      staveNote.getSVGElement()?.setAttribute('data-note-id', bar.notes[k].note.id)
    })

    for (const beam of beams) beam.setContext(ctx).draw()

    // A beam draws the stems of its notes itself, outside each note's own group. Tag those stems with their note's id
    // so a selected or playing note is coloured whole, and clicking the stem still picks the note.
    staveNotes.forEach((staveNote, k) => {
      const stem = staveNote.getStem()?.getSVGElement()
      if (stem && !staveNote.getSVGElement()?.contains(stem)) stem.setAttribute(PART_OF, bar.notes[k].note.id)
      drawn.push({ note: bar.notes[k].note, tiedIn: bar.notes[k].tiedIn, slurredIn: bar.notes[k].slurredIn, staveNote })
    })
  })

  // Ties last, once every note has its place. One that runs past the end of the line (or arrives from the line before)
  // is drawn as a half tie reaching to the edge, and the other half is on the neighbouring line.
  drawn.forEach(({ note, tiedIn, staveNote }, k) => {
    if (k === 0 && tiedIn) drawTie(ctx, note.id, null, staveNote)
    if (note.tied) drawTie(ctx, note.id, staveNote, drawn[k + 1]?.staveNote ?? null)
  })

  // Slurs: one arc for each run of notes slurred on to the next. A run that carries on past the end of the line (or arrives from
  // the one before) is drawn as a half arc reaching to the edge, like a tie.
  let start: number | null = null
  let fromEdge = false
  for (let k = 0; k < drawn.length; k++) {
    const { note, slurredIn } = drawn[k]
    if (start === null && (note.slurred || (k === 0 && slurredIn))) {
      start = k
      fromEdge = k === 0 && slurredIn
    }
    if (start !== null && !note.slurred) {
      const run = drawn.slice(start, k + 1).map((d) => d.staveNote)
      drawSlur(ctx, drawn[fromEdge ? k : start].note.id, fromEdge ? undefined : drawn[start].staveNote, drawn[k].staveNote, run)
      start = null
    }
  }
  if (start !== null) {
    const run = drawn.slice(start).map((d) => d.staveNote)
    drawSlur(ctx, drawn[start].note.id, fromEdge ? undefined : drawn[start].staveNote, undefined, run)
  }
}

/** Draw a slur over the notes of one run, in a group tagged with a note of it. It sits on the notehead side when all the stems agree, above otherwise. */
function drawSlur(ctx: Ctx, noteId: string, first: StaveNote | undefined, last: StaveNote | undefined, run: StaveNote[]) {
  const allUp = run.every((staveNote) => staveNote.getStemDirection() === Stem.UP)
  const slur = new Curve(first, last, { openingDirection: allUp ? 'up' : 'down' })
  const group = ctx.openGroup('slur')
  slur.setContext(ctx).draw()
  ctx.closeGroup()
  if (group instanceof SVGElement) group.setAttribute(PART_OF, noteId)
}

/** Draw a tie, in a group tagged with its note so it is coloured and clicked with it. A null end is the edge of the line. */
function drawTie(ctx: Ctx, noteId: string, first: StaveNote | null, last: StaveNote | null) {
  const tie = new StaveTie({ firstNote: first, lastNote: last, firstIndexes: [0], lastIndexes: [0] })
  const group = ctx.openGroup('tie')
  tie.setContext(ctx).draw()
  ctx.closeGroup()
  if (group instanceof SVGElement) group.setAttribute(PART_OF, noteId)
}

type Entry = { rest: boolean; dur: Duration }

/** The translucent note that follows the pointer while writing. */
function drawGhost(host: HTMLElement, width: number, hit: Hit, entry: Entry) {
  const color = themeColor(host, '--primary')
  const renderer = new Renderer(host as HTMLDivElement, Renderer.Backends.SVG)
  renderer.resize(width, SYSTEM_HEIGHT)
  const ctx = renderer.getContext()
  ctx.setFillStyle(color)
  ctx.setStrokeStyle(color)

  // The note only needs a stave to turn its pitch into a y position; the stave itself is never drawn.
  const stave = new Stave(0, 0, width)
  stave.setContext(ctx)
  const ghost = toStaveNote({ rest: entry.rest, step: hit.step, dur: entry.dur })
  positionNote(ctx, stave, ghost, hit.x)
  ghost.draw()
}

type StaffProps = {
  system: System
  /** Pixel width of the line. */
  width: number
  /** The notes that are sounding right now (a run of tied notes is one sound), drawn in orange. */
  playingIds?: readonly string[]
  /** The selected notes (one, or a run), drawn in blue. */
  selectedIds?: readonly string[]
  /** The stretch of music marked for practice, drawn as a pale band behind the notes. */
  section?: BeatRange | null
  /** Coloured bands behind stretches of the music (the teacher's highlights). */
  highlights?: readonly Highlight[]
  /** Teacher: the selected run (two or more notes), drawn as a faint band behind them, like selected text. */
  selection?: BeatRange | null
  /** Teacher: a highlight was clicked (not one of its notes): select everything it covers. */
  onSelectRange?: (range: BeatRange) => void
  /** Set while the teacher is writing notes: shows the ghost note and turns clicks into placements. */
  entry?: Entry | null
  /** Click while writing: put the entry before the note at `index` (or at the end), at pitch `step`. */
  onPlace?: (index: number, step: number) => void
  /** Click while not writing: a note was clicked, or null for empty staff. `extend` is true with Shift held. */
  onSelect?: (id: string | null, extend: boolean) => void
  /** Student screen: a row of letter-name circles (C D E…) under the notes. */
  showNames?: boolean
  /** Student screen: flag this note with a "New!" badge (the teacher just changed it). */
  newNoteId?: string | null
  /** Student screen: the number of the first bar at the start of every line after the first, since lines wrap differently from the teacher's. */
  showBarNumber?: boolean
}


const NONE: readonly string[] = []
const NO_HIGHLIGHTS: readonly Highlight[] = []

const sameHit = (a: Hit | null, b: Hit | null) =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.slot.index === b.slot.index &&
    a.slot.beatInBar === b.slot.beatInBar &&
    a.step === b.step)

export function Staff({
  system,
  width,
  playingIds = NONE,
  selectedIds = NONE,
  section = null,
  highlights = NO_HIGHLIGHTS,
  selection = null,
  onSelectRange,
  entry = null,
  onPlace,
  onSelect,
  showNames = false,
  newNoteId = null,
  showBarNumber = false,
}: StaffProps) {
  const noteHostRef = useRef<HTMLDivElement>(null)
  const ghostHostRef = useRef<HTMLDivElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const [lastHover, setHover] = useState<Hit | null>(null)

  const writing = entry !== null
  const hover = writing ? lastHover : null // no ghost unless the teacher is writing
  const entryRest = entry?.rest
  const entryDur = entry?.dur
  // A note that would run over the bar line is written as tied notes (or rests), split there: the ghost says so.
  const crosses = hover !== null && entryDur !== undefined ? !fitsInBar(hover.slot.beatInBar, entryDur) : false

  useEffect(() => {
    const host = noteHostRef.current
    if (!host || width <= 0) return
    host.replaceChildren() // clear before every draw
    drawSystem(host, system, width)
    return () => host.replaceChildren()
  }, [system, width])

  // Colour the selected / playing notes by flipping an attribute: no redraw, so no flicker on every beat.
  // Runs after the draw effect above, and again after any redraw, so the colour survives edits and resizes.
  useEffect(() => {
    const host = noteHostRef.current
    if (!host) return
    host.querySelectorAll('[data-mark]').forEach((el) => el.removeAttribute('data-mark'))
    const mark = (id: string, kind: 'selected' | 'playing') => {
      const quoted = CSS.escape(id)
      host.querySelectorAll(`[data-note-id="${quoted}"], [${PART_OF}="${quoted}"]`).forEach((el) => el.setAttribute('data-mark', kind))
    }
    selectedIds.forEach((id) => mark(id, 'selected'))
    playingIds.forEach((id) => mark(id, 'playing')) // orange wins over blue
  }, [selectedIds, playingIds, system, width])

  // Where the letter circles, the labels and the "New!" badge go: the same spots the notes are drawn at.
  const positions = useMemo(() => notePositions(system, width), [system, width])

  const nameSize = useMemo(() => nameCircleSize(positions), [positions])
  const labelWidth = useMemo(() => labelWidths(positions, width), [positions, width])

  const band = useMemo(() => (section === null ? null : sectionSpan(system, width, section)), [section, system, width])
  const selectionBand = useMemo(() => (selection === null ? null : sectionSpan(system, width, selection)), [selection, system, width])
  const highlightBands = useMemo(
    () =>
      highlights.flatMap((highlight) => {
        const span = sectionSpan(system, width, highlight)
        return span === null ? [] : [{ highlight, span }]
      }),
    [highlights, system, width],
  )

  useEffect(() => {
    const host = ghostHostRef.current
    if (!host) return
    host.replaceChildren()
    if (!hover || entryRest === undefined || entryDur === undefined || width <= 0) return
    drawGhost(host, width, hover, { rest: entryRest, dur: entryDur })
  }, [hover, entryRest, entryDur, width])

  const locate = (e: MouseEvent | PointerEvent): Hit | null => {
    const box = boxRef.current?.getBoundingClientRect()
    return box ? hitTest(system, width, e.clientX - box.left, e.clientY - box.top) : null
  }

  const handlePointerMove = (e: PointerEvent) => {
    if (!writing) {
      setHover(null) // forget the last spot, so turning note input on does not flash an old ghost
      return
    }
    const hit = locate(e)
    setHover((previous) => (sameHit(previous, hit) ? previous : hit))
  }

  const handleClick = (e: MouseEvent) => {
    if (writing && onPlace) {
      const hit = locate(e)
      if (hit) onPlace(hit.slot.index, hit.step)
      setHover(null) // the staff is about to change; the ghost comes back on the next pointer move
      return
    }
    if (onSelect) {
      const note = e.target instanceof Element ? e.target.closest(`[data-note-id], [${PART_OF}]`) : null
      const id = note?.getAttribute('data-note-id') ?? note?.getAttribute(PART_OF) ?? null
      // Empty staff inside a highlight picks everything the highlight covers (a note inside it still picks just that note).
      if (id === null && !e.shiftKey && onSelectRange) {
        const box = boxRef.current?.getBoundingClientRect()
        const x = box ? e.clientX - box.left : -1
        const y = box ? e.clientY - box.top : -1
        const hit = highlightBands.find(
          ({ span }) => x >= span.x && x <= span.x + span.width && y >= PLAYHEAD_TOP && y <= PLAYHEAD_TOP + PLAYHEAD_HEIGHT,
        )
        if (hit) {
          onSelectRange({ from: hit.highlight.from, to: hit.highlight.to })
          return
        }
      }
      onSelect(id, e.shiftKey)
    }
  }

  const first = system.bars[0].index + 1
  const last = system.bars[system.bars.length - 1].index + 1
  const label =
    hover === null || entry === null
      ? null
      : entry.rest
        ? crosses
          ? 'Rest, split at the bar line'
          : 'Rest'
        : `${stepToPitch(hover.step).name}${crosses ? ' + tie over the bar line' : ''}`

  return (
    <div
      ref={boxRef}
      // isolate: the section band sits behind the notes, but must stay in front of the page behind the staff.
      className={cn('relative isolate', writing && 'cursor-crosshair')}
      style={{ height: systemHeight(showNames) }}
      onPointerMove={handlePointerMove}
      onPointerLeave={() => setHover(null)}
      onClick={handleClick}
    >
      {highlightBands.map(({ highlight, span }) => (
        <div
          key={highlight.from}
          aria-hidden
          data-highlight={highlight.color}
          className={cn(
            'pointer-events-none absolute -z-10',
            HIGHLIGHT_BAND[highlight.color],
            span.starts && 'rounded-l-md',
            span.ends && 'rounded-r-md',
          )}
          style={{ left: span.x, width: span.width, top: PLAYHEAD_TOP, height: PLAYHEAD_HEIGHT }}
        />
      ))}
      {selectionBand !== null && (
        <div
          aria-hidden
          data-selection-band
          className={cn(
            'pointer-events-none absolute -z-10 bg-primary/15',
            selectionBand.starts && 'rounded-l-md',
            selectionBand.ends && 'rounded-r-md',
          )}
          style={{ left: selectionBand.x, width: selectionBand.width, top: PLAYHEAD_TOP, height: PLAYHEAD_HEIGHT }}
        />
      )}
      {band !== null && (
        <div
          aria-hidden
          data-section
          className={cn(
            'pointer-events-none absolute -z-10 bg-primary/10',
            band.starts && 'rounded-l-md border-l-2 border-primary/50',
            band.ends && 'rounded-r-md border-r-2 border-primary/50',
          )}
          style={{ left: band.x, width: band.width, top: PLAYHEAD_TOP, height: PLAYHEAD_HEIGHT }}
        />
      )}
      <div
        ref={noteHostRef}
        role="img"
        aria-label={`Staff line ${system.index + 1}, bars ${first} to ${last}`}
        className={MARK_STYLES}
      />
      <div
        ref={ghostHostRef}
        aria-hidden
        className={cn(
          'pointer-events-none absolute inset-0 opacity-60',
          '[&_path]:stroke-primary',
        )}
      />
      {showBarNumber && system.index > 0 && (
        <span
          aria-hidden
          data-bar-number={first}
          className="pointer-events-none absolute top-1.5 left-1.5 text-[13px] leading-none font-extrabold text-muted-foreground"
        >
          {first}
        </span>
      )}
      {showNames &&
        positions.map(({ id, letter, x }) => {
          if (letter === null) return null // a rest has no letter
          const size = nameSize
          const playing = playingIds.includes(id)
          return (
            <span
              key={id}
              aria-hidden
              data-letter={letter}
              className={cn(
                'pointer-events-none absolute flex items-center justify-center rounded-full font-heading font-extrabold transition-colors',
                playing ? 'bg-playing text-playing-foreground' : 'bg-primary-soft text-primary',
              )}
              style={{
                left: x - size / 2,
                top: SYSTEM_HEIGHT + 2,
                width: size,
                height: size,
                fontSize: Math.round(size * 0.6),
              }}
            >
              {letter}
            </span>
          )
        })}
      {positions.map(({ id, label, x }) => {
        if (label === null) return null
        return (
          <span
            key={`label-${id}`}
            data-label={id}
            // Part of the note (see PART_OF), so a click on it picks the note on the teacher's screen.
            data-part-of={id}
            className="absolute -translate-x-1/2 truncate text-center text-xs leading-4 font-bold whitespace-nowrap text-foreground"
            // Wider than the room before the next label and it is cut off with an ellipsis instead of running into it.
            style={{ left: x, top: LABEL_TOP, maxWidth: labelWidth.get(id) }}
          >
            {label}
          </span>
        )
      })}
      {positions.map(({ id, label, x }) =>
        id === newNoteId ? (
          <Badge
            key={id}
            data-new-note={id}
            className="pointer-events-none absolute h-5 -translate-x-1/2 px-1.5 text-xs font-extrabold"
            // A labelled note has its label in the badge's usual place: the badge sits just under it instead (not beside it, which would hide the next words).
            style={{ left: x, top: label === null ? 0 : LABEL_TOP + LABEL_HEIGHT }}
          >
            New!
          </Badge>
        ) : null,
      )}
      {hover !== null && label !== null && (
        <span
          className={cn(
            'pointer-events-none absolute rounded-md bg-primary px-1.5 py-0.5 text-xs font-bold whitespace-nowrap text-primary-foreground shadow-sm',
          )}
          style={{
            left: hover.x + HEAD_WIDTH + 8,
            top: Math.max(0, stepToY(entry?.rest ? 4 : hover.step) - 26),
          }}
        >
          {label}
        </span>
      )}
    </div>
  )
}
