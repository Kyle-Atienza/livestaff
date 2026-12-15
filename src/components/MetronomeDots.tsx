import { cn } from '@/lib/utils'

type MetronomeDotsProps = {
  /** How many beats in a bar: one dot each. */
  beatsPerBar: number
  /** The dot to light (0 = beat 1), or null when the metronome is off. */
  active: number | null
  /** `lg` for the student screen (big, easy to follow); `sm` for the teacher's drawer. */
  size?: 'sm' | 'lg'
  className?: string
}

/** One dot per beat in the bar, the current one in orange. Beat 1 is accented: a bigger dot with a ring. */
export function MetronomeDots({ beatsPerBar, active, size = 'sm', className }: MetronomeDotsProps) {
  return (
    <div
      role="img"
      aria-label={active === null ? 'Metronome off' : `Beat ${active + 1} of ${beatsPerBar}`}
      data-active={active ?? undefined}
      className={cn('flex items-center justify-center', size === 'lg' ? 'gap-4 sm:gap-6' : 'gap-2', className)}
    >
      {Array.from({ length: beatsPerBar }, (_, beat) => (
        <span
          key={beat}
          data-beat={beat}
          data-lit={beat === active ? '' : undefined}
          className={cn(
            'rounded-full transition-colors duration-75',
            size === 'lg' ? (beat === 0 ? 'size-16 sm:size-20' : 'size-12 sm:size-16') : beat === 0 ? 'size-5' : 'size-4',
            beat === active ? 'bg-playing' : 'bg-border',
            beat === 0 && 'ring-2 ring-offset-2 ring-offset-card',
            beat === 0 && (beat === active ? 'ring-playing' : 'ring-playing-light'),
          )}
        />
      ))}
    </div>
  )
}
