import { useState } from 'react'
import { ChevronDown, Eraser, Paintbrush } from 'lucide-react'
import { HIGHLIGHT_SWATCH } from '@/components/highlightStyles'
import { Tip } from '@/components/Tip'
import { ON } from '@/components/toggleStyles'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Separator } from '@/components/ui/separator'
import { cn } from '@/lib/utils'
import { HIGHLIGHT_COLORS, HIGHLIGHT_NAMES, highlightAction } from '@/music/highlights'
import { sectionOfIds } from '@/music/section'
import { rangeIds } from '@/music/selection'
import { useScoreStore } from '@/store/score'

/**
 * The Highlight button, like a word processor's highlighter: one click puts the last colour on the selected notes (again: takes it off),
 * and the arrow beside it opens the other colours, the eraser and "Clear all". Highlights are for the lesson, not the song:
 * students see them straight away, and they are not saved.
 */
export function HighlightMenu({ onClosed }: { onClosed: () => void }) {
  const [open, setOpen] = useState(false)
  const hasSelection = useScoreStore((s) => s.selectedId !== null)
  const count = useScoreStore((s) => s.display.highlights.length)
  // The colour the whole selection already has, so its swatch shows as chosen (picking it again takes it off).
  const current = useScoreStore((s) => {
    const range = sectionOfIds(s.score.notes, rangeIds(s.score.notes, s.anchorId, s.selectedId))
    if (range === null) return null
    return HIGHLIGHT_COLORS.find((color) => highlightAction(s.display.highlights, range, color) === 'clear') ?? null
  })
  const lastColor = useScoreStore((s) => s.highlightColor)
  const { highlightSelection, quickHighlight, clearHighlights } = useScoreStore.getState()

  const pick = (color: (typeof HIGHLIGHT_COLORS)[number] | null) => {
    highlightSelection(color)
    setOpen(false)
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <div className="flex items-center">
        <Tip label={`${current === lastColor ? 'Take the highlight off' : `Highlight the selected notes in ${HIGHLIGHT_NAMES[lastColor].toLowerCase()}`}: you and your students see it (H)`}>
          <Button variant="ghost" aria-label="Highlight" disabled={!hasSelection} onClick={quickHighlight} className="gap-1.5 rounded-r-none pr-1.5 pl-2.5">
            <Paintbrush />
            Highlight
            <span aria-hidden className={cn('size-3 rounded-full ring-1 ring-foreground/20', HIGHLIGHT_SWATCH[lastColor])} />
          </Button>
        </Tip>
        <Tip label="Choose a highlight colour, or clear them">
          <PopoverTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="Highlight colours" disabled={!hasSelection && count === 0} className="w-5 rounded-l-none">
              <ChevronDown />
            </Button>
          </PopoverTrigger>
        </Tip>
      </div>
      <PopoverContent
        align="start"
        className="w-auto gap-2 p-2"
        // The toolbar keeps the score focused by cancelling mouse presses; presses in here are not its business.
        onMouseDown={(e) => e.stopPropagation()}
        onCloseAutoFocus={(e) => {
          e.preventDefault()
          onClosed()
        }}
      >
        <div role="group" aria-label="Highlight colour" className="flex items-center gap-1.5">
          {HIGHLIGHT_COLORS.map((color) => (
            <Tip key={color} label={current === color ? `Take the ${HIGHLIGHT_NAMES[color].toLowerCase()} highlight off` : `Highlight in ${HIGHLIGHT_NAMES[color].toLowerCase()}`}>
              <Button
                variant="outline"
                size="icon"
                aria-label={`${HIGHLIGHT_NAMES[color]} highlight`}
                aria-pressed={current === color}
                disabled={!hasSelection}
                onClick={() => pick(color)}
                className={ON}
              >
                <span aria-hidden className={cn('size-5 rounded-full ring-1 ring-foreground/20', HIGHLIGHT_SWATCH[color])} />
              </Button>
            </Tip>
          ))}
          <Separator orientation="vertical" className="mx-0.5 h-6" />
          <Tip label="Take the colour off the selected notes">
            <Button variant="ghost" size="icon" aria-label="No highlight" disabled={!hasSelection} onClick={() => pick(null)}>
              <Eraser />
            </Button>
          </Tip>
        </div>
        <Button
          variant="ghost"
          size="sm"
          disabled={count === 0}
          onClick={() => {
            clearHighlights()
            setOpen(false)
          }}
        >
          Clear all highlights
        </Button>
      </PopoverContent>
    </Popover>
  )
}
