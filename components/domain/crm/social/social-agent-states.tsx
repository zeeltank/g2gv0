'use client'

import { Skeleton } from '@/components/ui/skeleton'

/** The moment between choosing "Let the agent write it" and the agent screen being ready: the same two columns, in grey. */
export function AgentPanelLoading() {
  return (
    <div className="@container space-y-4" aria-busy="true" aria-label="Opening the agent">
      <Skeleton className="h-9 w-72" />
      <div className="grid gap-8 @3xl:grid-cols-[minmax(20rem,27.5rem)_minmax(22rem,1fr)]">
        <div className="space-y-6">
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
        <Skeleton className="hidden h-96 w-full @3xl:block" />
      </div>
    </div>
  )
}
