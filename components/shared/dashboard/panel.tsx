'use client'

import * as React from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

export type PanelState = 'ready' | 'loading' | 'error' | 'empty'

export interface PanelAction {
  label: string
  onSelect: () => void
  /** Needed when several panels show the same words ("Open"): the accessible name says which. */
  ariaLabel?: string
}

export interface PanelProps {
  title: string
  /** One quiet line under the title. */
  description?: string
  /** A link-style action in the header. */
  action?: PanelAction
  /** A panel fails alone: its own loading, error and empty states, so one slow or broken source never blanks the page. */
  state?: PanelState
  emptyText?: string
  emptyAction?: PanelAction
  errorText?: string
  onRetry?: () => void
  /** A page anchor, so a figure elsewhere can scroll to this card. */
  id?: string
  testId?: string
  className?: string
  children?: React.ReactNode
}

/**
 * The dashboard's one card: a title, an optional action, and a body that knows how to be loading, broken or empty.
 * Every dashboard in the product builds from this, so a card never looks or behaves differently from one module to the next.
 */
export function Panel({
  title, description, action, state = 'ready', emptyText, emptyAction, errorText, onRetry, id, testId, className, children,
}: PanelProps) {
  const titleId = React.useId()

  return (
    <Card id={id} role="region" aria-labelledby={titleId} data-testid={testId} className={cn('flex min-w-0 flex-col gap-4 p-5', className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 id={titleId} className="text-sm font-medium text-foreground">{title}</h2>
          {description && <p className="text-xs text-muted-foreground">{description}</p>}
        </div>
        {action && (
          <button
            type="button"
            onClick={action.onSelect}
            aria-label={action.ariaLabel}
            className="inline-flex min-h-6 shrink-0 items-center rounded-sm px-1 text-xs text-primary transition-colors hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {action.label}
          </button>
        )}
      </div>

      {state === 'loading' && (
        <div role="status" aria-label={`Loading ${title}`} className="flex flex-col gap-3">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      )}

      {state === 'error' && (
        <div role="alert" className="flex flex-col items-start gap-3">
          <p className="text-sm text-foreground">{errorText ?? 'This could not be loaded right now.'}</p>
          {onRetry && <Button variant="outline" size="sm" onClick={onRetry}>Try again</Button>}
        </div>
      )}

      {state === 'empty' && (
        <div className="flex flex-col items-start gap-3">
          <p className="text-sm text-muted-foreground">{emptyText ?? 'Nothing to show yet.'}</p>
          {emptyAction && <Button variant="outline" size="sm" onClick={emptyAction.onSelect}>{emptyAction.label}</Button>}
        </div>
      )}

      {state === 'ready' && children}
    </Card>
  )
}
