import * as React from 'react'
import { cn } from '@/lib/utils'

export interface HeroMetricProps {
  /** The one big figure, already formatted ("62%"). */
  value: string
  /** What the figure counts, in plain words ("of role requirements are met"). */
  label: string
  /** Sentences under the figure. */
  caption?: string
  /** Short facts under the figure, one per line (easier to read than one long paragraph). */
  notes?: string[]
  /** What sits between the figure and the caption (a trust bar). */
  children?: React.ReactNode
  className?: string
}

/** One number a person should see first. A dashboard has one of these; everything else is quieter. */
export function HeroMetric({ value, label, caption, notes, children, className }: HeroMetricProps) {
  return (
    <div className={cn('flex flex-col gap-3', className)}>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-4xl font-medium leading-none tabular-nums text-foreground">{value}</span>
        <span className="text-sm text-muted-foreground">{label}</span>
      </div>
      {children}
      {caption && <p className="text-sm text-muted-foreground">{caption}</p>}
      {notes && notes.length > 0 && (
        <ul className="flex flex-col gap-1.5 text-sm text-muted-foreground">
          {notes.map((note) => <li key={note}>{note}</li>)}
        </ul>
      )}
    </div>
  )
}
