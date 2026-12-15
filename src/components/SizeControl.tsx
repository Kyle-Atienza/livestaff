import { Minus, Plus, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'

type SizeControlProps = {
  /** 1 = 100%. */
  size: number
  canShrink: boolean
  canGrow: boolean
  onShrink: () => void
  onGrow: () => void
  onReset: () => void
}

/**
 * Student screen: make the notation smaller or bigger, or put it back to 100%. This is not a zoom: the music
 * is re-drawn at the new size and wraps to fit. Every button is 44 px, for small fingers.
 */
export function SizeControl({ size, canShrink, canGrow, onShrink, onGrow, onReset }: SizeControlProps) {
  const isDefault = size === 1
  return (
    <div role="group" aria-label="Notation size" className="flex items-center gap-1 rounded-xl bg-card p-1 ring-1 ring-border">
      <Button variant="ghost" className="size-11" aria-label="Smaller notes" disabled={!canShrink} onClick={onShrink}>
        <Minus />
      </Button>
      <span data-testid="size-label" role="status" className="w-12 text-center text-sm font-extrabold tabular-nums">
        {Math.round(size * 100)}%
      </span>
      <Button variant="ghost" className="size-11" aria-label="Bigger notes" disabled={!canGrow} onClick={onGrow}>
        <Plus />
      </Button>
      <Button
        variant="ghost"
        className="h-11 gap-1.5 px-3 font-bold"
        aria-label="Reset size to 100%"
        disabled={isDefault}
        onClick={onReset}
      >
        <RotateCcw />
        Reset
      </Button>
    </div>
  )
}
