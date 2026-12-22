'use client'

import { Suspense, type ReactNode } from 'react'
import { GanttSkeleton } from './gantt-states'
import { TimelineBody } from './timeline-body'
import { useTimelineUrl } from './use-timeline-url'

export interface PortfolioTimelineProps {
  /** The host opens its own task editor; without it a click on a task title does nothing. */
  onOpenTask?: (taskId: string) => void
  className?: string
  /** A host button for the toolbar's right end. */
  actions?: ReactNode
  /** Shown instead of the chart when there is nothing to draw. */
  empty?: ReactNode
  /** Change it when something on the page changed the tasks: the timeline asks the server again. */
  version?: number | string
}

/**
 * THE TIMELINE OF EVERY PROJECT THE PERSON MAY SEE, with the tasks that are in no project under a header for each person and the events of the projects. The filters of the merged Gantt
 * (Project, Workstream, Person, Type, Status, Date range) are in the toolbar and in the address.
 *
 * Over the server's cap of tasks it says so and asks for narrower filters instead of drawing a part of them.
 */
function PortfolioTimelineInner(props: PortfolioTimelineProps) {
  const { state, setState } = useTimelineUrl()
  return <TimelineBody mode="portfolio" state={state} onStateChange={setState} {...props} />
}

export function PortfolioTimeline(props: PortfolioTimelineProps) {
  return (
    <Suspense fallback={<GanttSkeleton />}>
      <PortfolioTimelineInner {...props} />
    </Suspense>
  )
}
