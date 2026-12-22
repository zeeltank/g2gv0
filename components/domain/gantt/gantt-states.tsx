'use client'

import { CalendarDays, CircleAlert, ListFilter } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { EMPTY_BODY, EMPTY_TITLE, ERROR_HINT, ERROR_TITLE, LOADING_LABEL } from './text'

/**
 * THE THREE STATES OF A CHART THAT HAS NOTHING TO SHOW YET (impeccable, Operate: skeletons not spinners, an empty state that teaches the next step, an error that says what to do).
 *
 * Loading is a skeleton with the shape of the chart (a header and rows), announced once as a status. It pulses only for a person who has not asked for reduced motion. The empty state is
 * the host's own when it gives one (`empty`), because only the host knows which button adds work. The error carries the server's sentence and a Retry.
 */

export function GanttSkeleton() {
  return (
    <div role="status" aria-label={LOADING_LABEL} aria-busy="true" data-gantt-loading className="overflow-hidden rounded-lg border border-border bg-card">
      <div className="h-14 border-b border-border bg-muted" />
      {Array.from({ length: 8 }, (_, index) => (
        <div key={index} className="flex h-9 items-center gap-3 border-b border-border/60 px-3">
          <Skeleton className="size-4 rounded-full motion-reduce:animate-none" />
          <Skeleton className="h-3 motion-reduce:animate-none" style={{ width: `${34 + ((index * 13) % 30)}%` }} />
        </div>
      ))}
    </div>
  )
}

export function GanttError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" data-gantt-error className="flex flex-col items-center gap-3 rounded-lg border border-destructive/40 bg-destructive/5 px-6 py-12 text-center">
      <CircleAlert className="size-8 text-destructive" strokeWidth={1.5} aria-hidden="true" />
      <p className="text-base font-medium text-foreground">{ERROR_TITLE}</p>
      <p className="max-w-md text-sm text-muted-foreground">
        {message} {ERROR_HINT}
      </p>
      <Button onClick={onRetry}>Try again</Button>
    </div>
  )
}

/** The server will not draw this many tasks and says so. Trying again would say the same, so there is no button for it: the filters above are the way on. */
export function GanttTooMany({ message }: { message: string }) {
  return (
    <div role="status" data-gantt-too-many className="flex flex-col items-center gap-2 rounded-lg border border-border bg-muted/40 px-6 py-12 text-center">
      <ListFilter className="size-8 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />
      <p className="text-base font-medium text-foreground">Too many tasks to draw at once</p>
      <p className="max-w-md text-pretty text-sm text-muted-foreground">{message} Use Filters above to choose a project, a person, a type or dates.</p>
    </div>
  )
}

export function GanttEmpty() {
  return (
    <div data-gantt-empty className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border px-6 py-12 text-center">
      <CalendarDays className="size-8 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />
      <p className="text-base font-medium text-foreground">{EMPTY_TITLE}</p>
      <p className="max-w-sm text-sm text-muted-foreground">{EMPTY_BODY}</p>
    </div>
  )
}
