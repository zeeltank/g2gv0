import type { ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, Info } from 'lucide-react'

import { cn } from '@/lib/utils'
import { Glyph } from './glyph'

const TONES = {
  info: { icon: Info, box: 'border-border bg-muted/40', mark: 'text-muted-foreground' },
  success: { icon: CheckCircle2, box: 'border-success/30 bg-success/5', mark: 'text-success' },
  warning: { icon: AlertTriangle, box: 'border-warning/40 bg-warning/5', mark: 'text-warning' },
  error: { icon: AlertTriangle, box: 'border-destructive/30 bg-destructive/5', mark: 'text-destructive' },
} as const

/**
 * A sentence about what just happened or what is wrong, with an optional action. Errors and warnings are announced at once (`role="alert"`); the rest wait their turn
 * (`role="status"`). The words are always the sentence: the icon and the tint are only a second way of seeing it.
 */
export function Notice({ tone = 'info', children, action, className }: { tone?: keyof typeof TONES; children: ReactNode; action?: ReactNode; className?: string }) {
  const style = TONES[tone]

  return (
    <div role={tone === 'error' || tone === 'warning' ? 'alert' : 'status'} className={cn('flex flex-wrap items-center gap-3 rounded-lg border px-4 py-3 text-sm text-foreground', style.box, className)}>
      <Glyph icon={style.icon} className={style.mark} />
      <div className="min-w-0 flex-1">{children}</div>
      {action}
    </div>
  )
}
