import { useState } from 'react'
import { Type } from 'lucide-react'
import { Tip } from '@/components/Tip'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { MAX_LABEL_LENGTH } from '@/music/labels'
import { rangeIds } from '@/music/selection'
import { useScoreStore } from '@/store/score'

/** The box itself. It is only on screen while open, so it starts from the note's current label each time. */
function LabelForm({ initial }: { initial: string }) {
  const [text, setText] = useState(initial)
  const { setLabel } = useScoreStore.getState()
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        setLabel(text)
      }}
    >
      <Label htmlFor="note-label">Label above the note</Label>
      <Input
        id="note-label"
        value={text}
        maxLength={MAX_LABEL_LENGTH}
        autoComplete="off"
        placeholder="1, mf, la…"
        onChange={(e) => setText(e.target.value)}
      />
      <p className="text-xs text-muted-foreground">Short labels fit best: one is cut off where the next label begins.</p>
      <div className="flex items-center justify-between">
        <Button type="button" variant="ghost" size="sm" disabled={initial === ''} onClick={() => setLabel('')}>
          Remove
        </Button>
        <Button type="submit" size="sm">
          Save
        </Button>
      </div>
    </form>
  )
}

/**
 * The Label button: write a few characters above the selected note (a finger number, a word, a lyric syllable).
 * The label belongs to the note, so it moves with it, is saved with the song and shows on every student's screen.
 */
export function LabelButton({ onClosed }: { onClosed: () => void }) {
  const open = useScoreStore((s) => s.labelEditorOpen)
  // The one selected note (a label goes on exactly one note), or null.
  const note = useScoreStore((s) => {
    const ids = rangeIds(s.score.notes, s.anchorId, s.selectedId)
    return ids.length === 1 ? (s.score.notes.find((candidate) => candidate.id === ids[0]) ?? null) : null
  })
  const { openLabelEditor, closeLabelEditor } = useScoreStore.getState()

  return (
    <Popover open={open} onOpenChange={(next) => (next ? openLabelEditor() : closeLabelEditor())}>
      <Tip label={note === null ? 'Label: select one note, then write a few characters above it (Enter)' : 'Write a label above the selected note (Enter)'}>
        <PopoverTrigger asChild>
          <Button variant="ghost" size="icon" aria-label="Label" disabled={note === null}>
            <Type />
          </Button>
        </PopoverTrigger>
      </Tip>
      <PopoverContent
        align="start"
        className="w-64"
        // The toolbar keeps the score focused by cancelling mouse presses, which would also stop the box from being clicked into.
        onMouseDown={(e) => e.stopPropagation()}
        onCloseAutoFocus={(e) => {
          e.preventDefault()
          onClosed()
        }}
      >
        <LabelForm key={note?.id} initial={note?.label ?? ''} />
      </PopoverContent>
    </Popover>
  )
}
