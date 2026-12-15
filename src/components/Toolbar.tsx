import { RadioGroup as RadioGroupPrimitive } from 'radix-ui'
import { FolderOpen, Highlighter, Metronome, Pencil, Play, Redo2, Repeat, SlidersHorizontal, Square, Trash2, Undo2 } from 'lucide-react'
import { HighlightMenu } from '@/components/HighlightMenu'
import { LabelButton } from '@/components/LabelButton'
import { Tip } from '@/components/Tip'
import { ON } from '@/components/toggleStyles'
import { Button } from '@/components/ui/button'
import { ButtonGroup } from '@/components/ui/button-group'
import { Separator } from '@/components/ui/separator'
import { Toggle } from '@/components/ui/toggle'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { cn } from '@/lib/utils'
import { BASE_DURATIONS, baseOf, canDot, isDotted } from '@/music/duration'
import { COUNT_IN_CHOICES, COUNT_IN_LABEL, isCountInBars } from '@/music/metronome'
import { rangeIds } from '@/music/selection'
import { slurAction } from '@/music/slurs'
import { tieAction } from '@/music/ties'
import { DURATION_NAMES, type BaseDuration, type Duration } from '@/music/types'
import { useScoreStore } from '@/store/score'

/** Noto Music glyphs for the buttons: note values, and the matching rests shown in Rest mode. */
const NOTE_GLYPH: Record<BaseDuration, string> = { 0.5: '\u{1D160}', 1: '\u{1D15F}', 2: '\u{1D15E}', 4: '\u{1D15D}' }
const REST_GLYPH: Record<BaseDuration, string> = { 0.5: '\u{1D13E}', 1: '\u{1D13D}', 2: '\u{1D13C}', 4: '\u{1D13B}' }
/** Keyboard shortcut for each length: 4 5 6 7. */
const DURATION_KEY: Record<BaseDuration, string> = { 0.5: '4', 1: '5', 2: '6', 4: '7' }

/** What each count-in button says when you hover it. */
const COUNT_IN_TIP = { 0: 'No count-in', 1: 'Count in one bar before the song', 2: 'Count in two bars before the song' } as const

function Glyph({ children }: { children: string }) {
  return (
    <span aria-hidden className="font-music text-2xl leading-none">
      {children}
    </span>
  )
}

/**
 * Button icons made like the length buttons: from the same quarter-note glyph, with the arc a score would draw.
 * A tie joins two notes of one pitch (the arc sits under their heads); a slur goes over notes that climb or fall.
 */
function TieIcon() {
  return (
    <span aria-hidden className="relative inline-flex items-end gap-1.5">
      <Glyph>{NOTE_GLYPH[1]}</Glyph>
      <Glyph>{NOTE_GLYPH[1]}</Glyph>
      <svg viewBox="0 0 30 24" className="absolute inset-0 size-full overflow-visible" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
        <path d="M3.5 21.5 Q 13 29 22.5 21.5" />
      </svg>
    </span>
  )
}

function SlurIcon() {
  return (
    <span aria-hidden className="relative inline-flex items-end gap-1">
      <span className="translate-y-1"><Glyph>{NOTE_GLYPH[1]}</Glyph></span>
      <Glyph>{NOTE_GLYPH[1]}</Glyph>
      <span className="-translate-y-1"><Glyph>{NOTE_GLYPH[1]}</Glyph></span>
      <svg viewBox="0 0 40 24" className="absolute inset-0 size-full overflow-visible" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
        <path d="M3 2 Q 20 -9 37 -3" />
      </svg>
    </span>
  )
}

type ToolbarProps = {
  onPlay: () => void
  onToggleMetronome: () => void
  onOpenSongs: () => void
  onOpenSettings: () => void
  /** A box or menu from the toolbar closed: put keyboard focus back on the score, so its shortcuts work again. */
  onFocusScore: () => void
}

export function Toolbar({ onPlay, onToggleMetronome, onOpenSongs, onOpenSettings, onFocusScore }: ToolbarProps) {
  const isPlaying = useScoreStore((s) => s.transport.action === 'play')
  const loop = useScoreStore((s) => s.loop)
  const hasSection = useScoreStore((s) => s.display.section !== null)
  const metronomeOn = useScoreStore((s) => s.metronome.on)
  const countInBars = useScoreStore((s) => s.metronome.countInBars)
  const inputMode = useScoreStore((s) => s.inputMode)
  const entryRest = useScoreStore((s) => s.entryRest)
  const entryDur = useScoreStore((s) => s.entryDur)
  // The length buttons show the selected note's length, but only when it is a single note.
  const selectedDur = useScoreStore((s) =>
    s.anchorId === s.selectedId ? s.score.notes.find((n) => n.id === s.selectedId)?.dur : undefined,
  )
  // What the Tie button would do with the selected notes: tie them, untie them, or (null) nothing: it needs two or more of the same pitch.
  const tieAct = useScoreStore((s) => tieAction(s.score.notes, rangeIds(s.score.notes, s.anchorId, s.selectedId)))
  // ...and the Slur button: slur them (any pitches), unslur them, or (null) nothing: it needs two or more notes, and no rests.
  const slurAct = useScoreStore((s) => slurAction(s.score.notes, rangeIds(s.score.notes, s.anchorId, s.selectedId)))
  const canUndo = useScoreStore((s) => s.past.length > 0)
  const canRedo = useScoreStore((s) => s.future.length > 0)
  const hasSelection = useScoreStore((s) => s.selectedId !== null)
  const {
    toggleInputMode,
    setEntryRest,
    pickDuration,
    toggleDot,
    toggleTie,
    toggleSlur,
    undo,
    redo,
    deleteSelected,
    stopPlaying,
    setLoop,
    toggleSection,
    setMetronomeOptions,
  } = useScoreStore.getState()

  // While writing, the buttons show the length being written; otherwise the length of the selected note.
  const shownDur: Duration = inputMode ? entryDur : (selectedDur ?? entryDur)
  const glyphs = entryRest ? REST_GLYPH : NOTE_GLYPH
  const kind = entryRest ? 'rest' : 'note'

  return (
    <div
      role="toolbar"
      aria-label="Notation tools"
      // Clicking a tool must not pull keyboard focus off the score, or the shortcuts would stop working.
      onMouseDown={(e) => e.preventDefault()}
      className="mx-auto flex w-full max-w-5xl flex-col gap-1.5 rounded-xl bg-card p-2 shadow-sm ring-1 ring-border"
    >
      {/* Row 1: writing the notes */}
      <div className="flex flex-wrap items-center gap-1.5">
        <Tip label="Note input (N)">
          <Toggle
            pressed={inputMode}
            onPressedChange={toggleInputMode}
            aria-label="Note input"
            className={cn('gap-1.5 px-3', ON)}
          >
            <Pencil />
            Note input
          </Toggle>
        </Tip>

        <Separator orientation="vertical" className="mx-1 h-6" />

        <ToggleGroup
          type="single"
          value={entryRest ? 'rest' : 'note'}
          onValueChange={(value) => value && setEntryRest(value === 'rest')}
          aria-label="Note or rest"
        >
          <Tip label="Note (R)">
            <ToggleGroupItem value="note" aria-label="Note" className={ON}>
              <Glyph>{NOTE_GLYPH[1]}</Glyph>
            </ToggleGroupItem>
          </Tip>
          <Tip label="Rest (R)">
            <ToggleGroupItem value="rest" aria-label="Rest" className={ON}>
              <Glyph>{REST_GLYPH[1]}</Glyph>
            </ToggleGroupItem>
          </Tip>
        </ToggleGroup>

        <Separator orientation="vertical" className="mx-1 h-6" />

        <ToggleGroup
          type="single"
          value={String(baseOf(shownDur))}
          onValueChange={(value) => value && pickDuration(Number(value) as BaseDuration)}
          aria-label="Length"
        >
          {BASE_DURATIONS.map((dur) => (
            <Tip key={dur} label={`${cap(DURATION_NAMES[dur])} ${kind} (${DURATION_KEY[dur]})`}>
              <ToggleGroupItem value={String(dur)} aria-label={`${cap(DURATION_NAMES[dur])} ${kind}`} className={ON}>
                <Glyph>{glyphs[dur]}</Glyph>
              </ToggleGroupItem>
            </Tip>
          ))}
        </ToggleGroup>

        {/* A dot makes the length half as long again (a quarter becomes 1½ beats). Only quarter and half can take one. */}
        <Tip label="Dotted: half as long again (.)">
          <Toggle
            pressed={isDotted(shownDur)}
            onPressedChange={toggleDot}
            disabled={!canDot(shownDur)}
            aria-label="Dotted"
            className={ON}
          >
            {/* A quarter note with its dot, so the button reads as "dotted". */}
            <Glyph>{glyphs[1]}</Glyph>
            <span aria-hidden className="-ml-0.5 size-1.5 translate-y-1 self-center rounded-full bg-current" />
          </Toggle>
        </Tip>

        <Separator orientation="vertical" className="mx-1 h-6" />

        {/* Select two or more neighbouring notes of the same pitch, then tie them into one held sound. */}
        <Tip label={tieAct === 'untie' ? 'Untie the selected notes (T)' : 'Tie the selected notes: select two or more of the same pitch (T)'}>
          <Toggle
            pressed={tieAct === 'untie'}
            onPressedChange={toggleTie}
            disabled={tieAct === null}
            aria-label="Tie"
            className={cn('gap-1.5 px-3', ON)}
          >
            <TieIcon />
            Tie
          </Toggle>
        </Tip>

        {/* Select two or more neighbouring notes of any pitch, then slur them: played smoothly, joined by one arc. */}
        <Tip label={slurAct === 'unslur' ? 'Take the slur off the selected notes (S)' : 'Slur the selected notes: play them smoothly, joined (S)'}>
          <Toggle
            pressed={slurAct === 'unslur'}
            onPressedChange={toggleSlur}
            disabled={slurAct === null}
            aria-label="Slur"
            className={cn('gap-1.5 px-3', ON)}
          >
            <SlurIcon />
            Slur
          </Toggle>
        </Tip>

        <Separator orientation="vertical" className="mx-1 h-6" />

        {/* Text above a note (saved with the song), and coloured bands behind the music (for this lesson only). */}
        <LabelButton onClosed={onFocusScore} />
        <HighlightMenu onClosed={onFocusScore} />

        <Separator orientation="vertical" className="mx-1 h-6" />

        <Tip label="Undo (Ctrl+Z)">
          <Button variant="ghost" size="icon" aria-label="Undo" disabled={!canUndo} onClick={undo}>
            <Undo2 />
          </Button>
        </Tip>
        <Tip label="Redo (Ctrl+Shift+Z)">
          <Button variant="ghost" size="icon" aria-label="Redo" disabled={!canRedo} onClick={redo}>
            <Redo2 />
          </Button>
        </Tip>
        <Tip label="Delete (Del)">
          <Button variant="ghost" size="icon" aria-label="Delete" disabled={!hasSelection} onClick={deleteSelected}>
            <Trash2 />
          </Button>
        </Tip>
      </div>

      <Separator />

      {/* Row 2: playing it, the saved songs, and the class settings */}
      <div className="flex flex-wrap items-center gap-1.5">
        <Tip label={hasSection ? 'Play the marked section for everyone (Space)' : 'Play for everyone (Space)'}>
          <Button onClick={onPlay} aria-label="Play" className="px-3">
            <Play />
            Play
          </Button>
        </Tip>
        <Tip label="Stop (Space)">
          <Button variant="outline" onClick={stopPlaying} aria-label="Stop" disabled={!isPlaying} className="px-3">
            <Square />
            Stop
          </Button>
        </Tip>
        <Tip label={loop ? 'Looping: play goes round and round' : 'Loop: play goes round and round'}>
          <Toggle pressed={loop} onPressedChange={setLoop} aria-label="Loop" className={cn('gap-1.5 px-3', ON)}>
            <Repeat />
            Loop
          </Toggle>
        </Tip>
        <Tip label={hasSection ? 'Clear the marked section (L)' : 'Mark the selected notes as a section to practise (L)'}>
          <Toggle
            pressed={hasSection}
            onPressedChange={toggleSection}
            disabled={!hasSection && !hasSelection}
            aria-label="Section"
            className={cn('gap-1.5 px-3', ON)}
          >
            <Highlighter />
            Section
          </Toggle>
        </Tip>
        <Tip label={metronomeOn ? 'Metronome on: clicks along with the song' : 'Metronome off: click along with the song'}>
          <Toggle
            pressed={metronomeOn}
            onPressedChange={onToggleMetronome}
            aria-label="Metronome"
            className={cn('gap-1.5 px-3', ON)}
          >
            <Metronome />
            Metronome
          </Toggle>
        </Tip>

        {/* Right beside the metronome: the clicks before the song, which sound even with the metronome off.
            A button group that behaves as a radio group: one choice always, Tab lands on it, arrow keys move and choose. */}
        <div className="flex items-center gap-1.5">
          <span id="count-in-label" className="pl-1 text-sm font-semibold text-muted-foreground">
            Count-in
          </span>
          <RadioGroupPrimitive.Root
            asChild
            value={String(countInBars)}
            onValueChange={(value) => {
              const bars = Number(value)
              if (isCountInBars(bars)) setMetronomeOptions({ countInBars: bars })
            }}
            aria-labelledby="count-in-label"
          >
            <ButtonGroup>
              {COUNT_IN_CHOICES.map((bars) => (
                <Tip key={bars} label={COUNT_IN_TIP[bars]}>
                  <RadioGroupPrimitive.Item asChild value={String(bars)}>
                    <Button variant="outline" className={cn('px-2.5 whitespace-nowrap', ON)}>
                      {COUNT_IN_LABEL[bars]}
                    </Button>
                  </RadioGroupPrimitive.Item>
                </Tip>
              ))}
            </ButtonGroup>
          </RadioGroupPrimitive.Root>
        </div>

        {/* Together, so when the row is too narrow they wrap as a pair instead of leaving one alone. */}
        <div className="ml-auto flex items-center gap-1.5">
          <Tip label="Your saved songs">
            <Button variant="ghost" onClick={onOpenSongs} aria-label="Songs" className="gap-1.5 px-3">
              <FolderOpen />
              Songs
            </Button>
          </Tip>
          <Tip label="Class settings">
            <Button variant="ghost" onClick={onOpenSettings} aria-label="Class settings" className="gap-1.5 px-3">
              <SlidersHorizontal />
              Class settings
            </Button>
          </Tip>
        </div>
      </div>
    </div>
  )
}

const cap = (text: string) => text[0].toUpperCase() + text.slice(1)
