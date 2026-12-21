import type { StepStatus } from '@/services/onboarding-guide/types'
import { cn } from '@/lib/utils'

/**
 * The checkbox: the one thing in this product that looks like this.
 *
 *   empty box        to do
 *   box with a tick  the system found the proof (the person never ticks it)
 *   box with a dash  skipped
 *   dotted box       waiting on another step
 *
 * It is drawn, not taken from an icon set, and it is hidden from assistive technology on purpose: the status is always written next to it as text (`statusText`), so the box
 * would only say it twice. Shape carries the state, never colour alone.
 */
export function StepMark({ status, className }: { status: StepStatus; className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      width="20"
      height="20"
      aria-hidden="true"
      focusable="false"
      data-mark={status}
      className={cn('size-5 shrink-0', status === 'done' ? 'text-primary' : 'text-muted-foreground', className)}
    >
      {status === 'done' ? (
        <>
          <rect x="1" y="1" width="18" height="18" rx="3" fill="currentColor" />
          <path d="M5.75 10.25 8.5 13l5.75-6" fill="none" stroke="var(--primary-foreground)" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
        </>
      ) : (
        <rect
          x="1.75"
          y="1.75"
          width="16.5"
          height="16.5"
          rx="3"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeDasharray={status === 'waiting' ? '1.5 3' : undefined}
          strokeLinecap={status === 'waiting' ? 'round' : undefined}
        />
      )}
      {status === 'skipped' && <path d="M6 10h8" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />}
    </svg>
  )
}
