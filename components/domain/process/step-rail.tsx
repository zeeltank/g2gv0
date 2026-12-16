import { drawsEveryTick, railBlocks, railText, type RailSegment } from '@/lib/process/rail'
import type { RunStatus, RunStepState } from '@/lib/process/types'
import { cn } from '@/lib/utils'

/**
 * The step rail: the one piece of decoration in the Process builder, and the same in a list row, in the header of a run and in a run's summary.
 *
 * It is a picture with a sentence: the whole rail is one image (`role="img"`) named by `railText`, so a screen reader hears "Step 3 of 7: Interview, in progress" and never
 * a row of unlabelled shapes. Colour only ever says state, and state is also in the sentence; the step that is current is taller (compact) or ringed (full), so it can be told
 * apart without telling blue from grey.
 */

// The success green on its own is too pale to see against a white card (2.3 to 1), so a finished step is the green with some of the text colour in it, the way the status
// badges do it; the others are chosen to be told apart from "still to come" by lightness as well as by hue.
const TICK: Record<RunStepState, string> = {
  done: 'bg-[color-mix(in_oklab,var(--success)_70%,var(--foreground))]',
  now: 'bg-primary',
  next: 'bg-primary/50',
  upcoming: 'bg-muted-foreground/40',
  skipped: 'bg-muted-foreground/60',
  cancelled: 'bg-destructive/60',
}

const CHIP: Record<RunStepState, string> = {
  done: 'border-success/40 bg-success/10 text-foreground',
  now: 'border-primary bg-primary text-primary-foreground',
  next: 'border-primary/50 bg-primary/5 text-foreground',
  upcoming: 'border-border bg-muted text-muted-foreground',
  skipped: 'border-dashed border-border bg-background text-muted-foreground line-through',
  cancelled: 'border-destructive/40 bg-destructive/10 text-foreground',
}

export function StepRail({
  segments,
  runStatus = null,
  variant = 'compact',
  className,
}: {
  segments: RailSegment[]
  /** The status of the run these segments belong to; null when they describe a process nobody has started. */
  runStatus?: RunStatus | null
  variant?: 'compact' | 'full'
  className?: string
}) {
  const text = railText(segments, runStatus)

  if (segments.length === 0) return <span className={cn('text-xs text-muted-foreground', className)}>{text}</span>

  if (variant === 'full') {
    return (
      <div role="img" aria-label={text} className={cn('flex flex-wrap gap-1', className)}>
        {segments.map((segment) => (
          <span
            key={segment.index}
            aria-hidden="true"
            className={cn('flex size-6 items-center justify-center rounded-md border text-xs tabular-nums', CHIP[segment.state], segment.attention && 'ring-2 ring-warning ring-offset-1 ring-offset-background')}
          >
            {segment.index}
          </span>
        ))}
      </div>
    )
  }

  // Past sixteen steps the ticks would be slivers, so neighbours in the same state fold into one block each, as wide as the steps they stand for.
  const every = drawsEveryTick(segments)

  return (
    <span role="img" aria-label={text} className={cn('inline-flex h-4 w-24 items-center gap-0.5 align-middle', className)}>
      {every
        ? segments.map((segment) => (
            <span key={segment.index} aria-hidden="true" className={cn('min-w-0 flex-1 rounded-sm', segment.state === 'now' ? 'h-3' : 'h-1.5', TICK[segment.state], segment.attention && 'ring-1 ring-warning')} />
          ))
        : railBlocks(segments).map((block) => (
            <span
              key={block.first}
              aria-hidden="true"
              style={{ flexGrow: block.count }}
              className={cn('min-w-0 basis-0 rounded-sm', block.state === 'now' ? 'h-3' : 'h-1.5', TICK[block.state], block.attention && 'ring-1 ring-warning')}
            />
          ))}
    </span>
  )
}
