import { StatusBadge } from '@/components/ui/status-badge'
import { runStateLabel, runStatusLabel, statusLabel, stepTypeLabel } from '@/lib/process/labels'
import type { ProcessStatus, RunStatus, RunStepState } from '@/lib/process/types'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'

/** A process's status in the one colour language the product already has: published is green, a draft is amber, an archived process is grey. */
export function ProcessStatusChip({ status, size = 'sm' }: { status: ProcessStatus; size?: 'sm' | 'default' }) {
  const variant = status === 'active' ? 'active' : status === 'archived' ? 'inactive' : 'pending'

  return (
    <StatusBadge variant={variant} size={size}>
      {statusLabel(status)}
    </StatusBadge>
  )
}

export function RunStatusChip({ status, size = 'sm' }: { status: RunStatus; size?: 'sm' | 'default' }) {
  const variant = status === 'completed' ? 'active' : status === 'cancelled' ? 'error' : 'processing'

  return (
    <StatusBadge variant={variant} size={size}>
      {runStatusLabel(status)}
    </StatusBadge>
  )
}

const STATE_VARIANT = { done: 'active', now: 'processing', next: 'default', upcoming: 'inactive', skipped: 'inactive', cancelled: 'error' } as const

/**
 * Where a step of a run stands. A step still to come draws no chip (its card is already the quiet one, and a grey "Upcoming" on every one of them says nothing a person acts on);
 * the word is still in the page for a screen reader, which has no card to see.
 */
export function StepStateChip({ state }: { state: RunStepState }) {
  if (state === 'upcoming') return <span className="sr-only">{runStateLabel(state)}</span>

  return (
    <StatusBadge variant={STATE_VARIANT[state]} size="sm">
      {runStateLabel(state)}
    </StatusBadge>
  )
}

/** The kind of a step, shown only where it says something (a task is the usual case and needs no word). */
export function StepTypeChip({ type }: { type: string }) {
  if (type === 'task') return null

  return (
    <Badge variant="muted" className="shrink-0 px-2 py-0 font-normal">
      {stepTypeLabel(type)}
    </Badge>
  )
}

/** Said once, quietly, where a person who may only read would look for the button that changes something: a badge, not a paragraph, since the missing buttons already say the rest. */
export function ViewOnlyChip({ className }: { className?: string }) {
  return (
    <Badge variant="muted" className={cn('shrink-0 px-2 py-0.5 font-normal', className)}>
      View only
    </Badge>
  )
}

/**
 * In place of the state of the step that is waiting on the person looking: the one thing on the page that is theirs to do. It is drawn in the quiet look the "Next" state has,
 * not the blue of the button beside it, so the one filled thing on the card is the button that does it.
 */
export function YourTurnChip() {
  return (
    <StatusBadge variant="default" size="sm" className="shrink-0">
      Your turn
    </StatusBadge>
  )
}
