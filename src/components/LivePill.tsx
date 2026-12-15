import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import type { RoomStatus } from '@/realtime/useRoom'

const LOOK: Record<RoomStatus, { label: string; variant: 'secondary' | 'destructive' | 'outline'; live?: boolean }> = {
  live: { label: 'Live', variant: 'secondary', live: true },
  connecting: { label: 'Connecting…', variant: 'secondary' },
  offline: { label: 'Offline: reconnecting…', variant: 'destructive' },
  unconfigured: { label: 'Not connected', variant: 'outline' },
}

/** The connection pill: green "Live" when the room is joined, otherwise says what is going on. */
export function LivePill({ status, className }: { status: RoomStatus; className?: string }) {
  const { label, variant, live } = LOOK[status]
  return (
    <Badge
      role="status"
      data-status={status}
      variant={variant}
      className={cn('h-7 gap-1.5 px-3 text-sm', live && 'bg-live-soft text-live-foreground', className)}
    >
      {live && <span aria-hidden className="size-2 rounded-full bg-live" />}
      {label}
    </Badge>
  )
}
