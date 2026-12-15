import { Badge } from '@/components/ui/badge'
import { describeSelection } from '@/music/describe'
import { describeSection } from '@/music/section'
import { rangeIds } from '@/music/selection'
import { DURATION_NAMES } from '@/music/types'
import { useScoreStore } from '@/store/score'

/** Bottom bar: the mode, a hint (or why the last action did nothing), and what is selected. */
export function StatusBar() {
  const inputMode = useScoreStore((s) => s.inputMode)
  const entryRest = useScoreStore((s) => s.entryRest)
  const entryDur = useScoreStore((s) => s.entryDur)
  const notice = useScoreStore((s) => s.notice)
  const selection = useScoreStore((s) =>
    describeSelection(s.score.notes, rangeIds(s.score.notes, s.anchorId, s.selectedId)),
  )
  const count = useScoreStore((s) => rangeIds(s.score.notes, s.anchorId, s.selectedId).length)
  const section = useScoreStore((s) => (s.display.section === null ? null : describeSection(s.display.section)))

  const hint = inputMode
    ? `Click the staff to write a ${DURATION_NAMES[entryDur]} ${entryRest ? 'rest' : 'note'} · Esc to stop`
    : count > 1
      ? '↑ ↓ move them · T ties same notes · S slurs them · Del clears them · H highlights them · Shift+← → changes the selection · Esc to deselect'
      : count === 1
        ? '↑ ↓ change pitch · 4 5 6 7 change length · . dots it · Enter labels it · H highlights it · Del removes · Shift+click or drag selects more'
        : 'Click a note to select it, or drag across several · Ctrl/Cmd+A selects all · N starts note input'

  return (
    <footer className="mx-auto flex w-full max-w-5xl items-center gap-3 rounded-xl bg-card px-4 py-2 text-sm shadow-sm ring-1 ring-border">
      <Badge variant={inputMode ? 'default' : 'secondary'} className="shrink-0">
        {inputMode ? 'Note input' : 'Select'}
      </Badge>
      <span role="status" className={notice ? 'font-medium text-destructive' : 'text-muted-foreground'}>
        {notice ?? hint}
      </span>
      {section !== null && (
        <Badge variant="outline" className="ml-auto shrink-0 gap-1">
          Section · {section}
        </Badge>
      )}
      <span className={`${section === null ? 'ml-auto ' : ''}shrink-0 font-semibold`}>{selection ?? 'Nothing selected'}</span>
    </footer>
  )
}
