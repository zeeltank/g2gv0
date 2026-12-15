'use client'

import type { ComponentType, SVGProps } from 'react'
import { Archive, Ban, CircleCheck, CircleDashed, CirclePause, CirclePlay, CircleX, Clock3, FilePen, Hourglass, RefreshCw, SkipForward, TriangleAlert } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { StatusIcon, StatusLook } from '@/lib/automation/status'
import { CHIP_BASE, chipFor } from './look'

type Icon = ComponentType<SVGProps<SVGSVGElement>>

/** One line icon for each status icon name, from the one set the product already uses. They repeat the word; they never replace it. */
const ICONS: Record<StatusIcon, Icon> = {
  on: CirclePlay,
  paused: CirclePause,
  draft: FilePen,
  archived: Archive,
  done: CircleCheck,
  failed: CircleX,
  waiting: Hourglass,
  running: Clock3,
  skipped: SkipForward,
  cancelled: Ban,
  missed: TriangleAlert,
  retry: RefreshCw,
  unknown: CircleDashed,
}

/** A status as a chip: the word, always, and an icon beside it. */
export function StatusChip({ look, className }: { look: StatusLook; className?: string }) {
  const Glyph = ICONS[look.icon]

  return (
    <span className={cn(CHIP_BASE, chipFor(look.tone), className)}>
      <Glyph className="size-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
      {look.word}
    </span>
  )
}
