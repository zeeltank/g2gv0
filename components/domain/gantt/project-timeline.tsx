'use client'

import { Suspense, type ReactNode } from 'react'
import { GanttSkeleton } from './gantt-states'
import { TimelineBody } from './timeline-body'
import { useTimelineUrl } from './use-timeline-url'

export interface ProjectTimelineProps {
  projectId: string | number
  /** The host opens its own task editor; without it a click on a task title does nothing. */
  onOpenTask?: (taskId: string) => void
  className?: string
  /** A host button for the toolbar's right end ("+ Task"). */
  actions?: ReactNode
  /** Shown instead of the chart when the project has nothing to draw. */
  empty?: ReactNode
  /** Change it when something on the page changed the project's tasks: the timeline asks the server again. */
  version?: number | string
  /** When set, every move is refused with this sentence (an archived project). */
  readOnlyReason?: string
}

/**
 * THE TIMELINE OF ONE PROJECT: the project with the projects that are part of it, its workstreams and tasks, its tickets, milestones and dependencies, and the filters of the merged Gantt
 * (Workstream, Person, Type, Status, Date range) in the toolbar, kept in the address.
 *
 * The one place `useSearchParams` is read is under its own `Suspense`, so a host page that is built ahead of time does not need one of its own.
 */
function ProjectTimelineInner({ projectId, ...rest }: ProjectTimelineProps) {
  const { state, setState } = useTimelineUrl()
  return <TimelineBody mode="project" projectId={String(projectId)} state={state} onStateChange={setState} {...rest} />
}

export function ProjectTimeline(props: ProjectTimelineProps) {
  return (
    <Suspense fallback={<GanttSkeleton />}>
      <ProjectTimelineInner {...props} />
    </Suspense>
  )
}
