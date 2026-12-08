import * as React from 'react'
import { cn } from '@/lib/utils'

export interface DashboardPageProps {
  /** The module name, small, above the title. */
  eyebrow?: string
  title: string
  /** The page in one or two plain sentences, built from the numbers. */
  summary?: React.ReactNode
  /** Right of the title: a view switch, a Create menu. */
  actions?: React.ReactNode
  /** The filter row. */
  toolbar?: React.ReactNode
  /** One quiet line under the filters (what a filter does NOT narrow). */
  note?: React.ReactNode
  /** A message about the last click, above the content. */
  notice?: React.ReactNode
  children: React.ReactNode
  className?: string
}

/**
 * Grid for the cards: one column on a phone, twelve from `lg` up. Give each card a `lg:col-span-*` (and `lg:row-span-*` for a tall one). `items-start`: a card is as tall as its own
 * content, so a short card is never stretched into a big empty box beside a tall one.
 */
export const DASHBOARD_GRID = 'grid grid-cols-1 items-start gap-4 lg:grid-cols-12'

/**
 * The frame every module dashboard uses: a title, a one-sentence summary, actions on the right, a filter row, then the cards.
 * Nothing else about a module's dashboard is decided here, so each module keeps its own cards and only the frame is shared.
 */
export function DashboardPage({ eyebrow, title, summary, actions, toolbar, note, notice, children, className }: DashboardPageProps) {
  return (
    <div className={cn('flex h-full flex-col gap-6 overflow-y-auto p-6 g2g-scrollbar', className)}>
      <header className="flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-1">
            {eyebrow && <span className="text-xs text-muted-foreground">{eyebrow}</span>}
            <h1 className="text-xl font-medium text-foreground">{title}</h1>
            {summary && <p className="max-w-3xl text-base text-foreground">{summary}</p>}
          </div>
          {actions && <div className="flex shrink-0 flex-wrap items-center gap-3">{actions}</div>}
        </div>
        {toolbar}
        {note && <p className="text-sm text-muted-foreground">{note}</p>}
      </header>
      {notice}
      {children}
    </div>
  )
}
