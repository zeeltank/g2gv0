import { Circle, CircleCheck, CircleDot, CirclePause, type LucideIcon } from 'lucide-react'
import { STEP_LABEL } from '@/lib/portal/product'
import type { StepState } from '@/lib/portal/types'

/** A step's word, shape and ink: the list and the timeline say it the same way. */
export const STEP_STATE: Record<StepState, { label: string; icon: LucideIcon; ink: string }> = {
  done: { label: STEP_LABEL.done, icon: CircleCheck, ink: 'text-[color-mix(in_oklab,var(--success)_65%,var(--foreground))]' },
  in_progress: { label: STEP_LABEL.in_progress, icon: CircleDot, ink: 'text-primary' },
  on_hold: { label: STEP_LABEL.on_hold, icon: CirclePause, ink: 'text-[color-mix(in_oklab,var(--warning)_55%,var(--foreground))]' },
  upcoming: { label: STEP_LABEL.upcoming, icon: Circle, ink: 'text-muted-foreground' },
}
