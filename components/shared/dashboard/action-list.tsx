'use client'

import * as React from 'react'
import { ArrowRight } from 'lucide-react'
import { cn } from '@/lib/utils'
import { RowShell } from './row-shell'

export interface ActionItem {
  key: string
  /** What to do, as a sentence a person can act on ("4 assessments are waiting for review"). */
  title: string
  /** Why, in one short sentence. */
  detail?: string
  onSelect: () => void
  ariaLabel?: string
}

export interface ActionListProps {
  /** The few things to do first, numbered. */
  items: ActionItem[]
  /** Everything else that is open, one quiet line each. Shown, never hidden behind a click. */
  more?: ActionItem[]
  moreLabel?: string
  /** What is said when there is nothing to do - a real answer, not an empty box. */
  emptyText: string
  className?: string
}

/**
 * "What do I do now?" Actions come before analytics: the first few things are numbered and read like a to-do list, the rest follow in a quieter list underneath.
 */
export function ActionList({ items, more = [], moreLabel = 'Also open', emptyText, className }: ActionListProps) {
  if (items.length === 0 && more.length === 0) {
    return <p className={cn('text-sm text-foreground', className)}>{emptyText}</p>
  }

  return (
    <div className={cn('flex flex-col gap-3', className)}>
      {items.length > 0 && (
        <ol className="-mx-3 flex flex-col">
          {items.map((item, index) => (
            <li key={item.key} data-action={item.key}>
              <RowShell onSelect={item.onSelect} ariaLabel={item.ariaLabel} className="flex items-start gap-3 py-3">
                <span aria-hidden="true" className="w-4 shrink-0 text-sm tabular-nums text-muted-foreground">{index + 1}</span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-sm font-medium text-foreground">{item.title}</span>
                  {item.detail && <span className="text-xs text-muted-foreground">{item.detail}</span>}
                </span>
                <ArrowRight aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              </RowShell>
            </li>
          ))}
        </ol>
      )}

      {more.length > 0 && (
        <div className="flex flex-col gap-1 border-t border-border pt-3">
          <h3 className="text-xs text-muted-foreground">{moreLabel}</h3>
          <ul className="-mx-3 flex flex-col">
            {more.map((item) => (
              <li key={item.key} data-action={item.key}>
                <RowShell onSelect={item.onSelect} ariaLabel={item.ariaLabel} className="flex items-center gap-3 py-1.5">
                  <span className="min-w-0 flex-1 break-words text-sm text-foreground">{item.title}</span>
                  <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                </RowShell>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
