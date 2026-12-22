'use client'

/**
 * The Timeline tab of the Dependencies screen: the shared Gantt, drawn with `params={{ projectIds }}` from the one feed endpoint, in place of the read-only chart this tab used to hold (it drew a bar from
 * a task's status and could not be moved).
 *
 * The screen passes the projects its tasks belong to (all of them, or the one the screen's own project filter has chosen). This component keeps what the Gantt needs of its host: the scale and the
 * filters (in the component: this screen keeps its tabs in memory and has no address to put them in), the product's task panel for the task that is chosen, and an empty state that says what puts something
 * here when there is nothing to plan. After a change in the panel the Gantt is built again, so it asks the server.
 */

import { useMemo, useState, type ComponentType } from 'react'
import { GitMerge } from 'lucide-react'
import { EmptyState } from '@/components/ui/empty-state'
import { GanttView, NO_GANTT_FILTERS, type GanttFilters, type GanttScale, type GanttViewProps } from '@/components/domain/gantt'
import { MyTaskDetailsDrawer } from './my-task-details-drawer'

/** The props the Task Management task panel is opened with (this tab hands one to it). */
export interface TaskDrawerProps {
  taskId: string | null
  open: boolean
  onClose: () => void
  onUpdated: () => void
}

export function DependenciesTimeline({ projectIds, Gantt = GanttView, TaskDrawer = MyTaskDetailsDrawer }: {
  /** The projects whose tasks to draw. Ids as the screen holds them (text). */
  projectIds: readonly string[]
  /** The Gantt and the task panel; the real ones unless a test puts stand-ins here. */
  Gantt?: ComponentType<GanttViewProps>
  TaskDrawer?: ComponentType<TaskDrawerProps>
}) {
  const [scale, setScale] = useState<GanttScale>('week')
  const [filters, setFilters] = useState<GanttFilters>(NO_GANTT_FILTERS)
  const [openTaskId, setOpenTaskId] = useState<string | null>(null)
  const [version, setVersion] = useState(0)

  // One params object for as long as the same projects are drawn: a new one on every render would make the Gantt ask the server again on every render.
  const key = [...new Set(projectIds)].sort().join(',')
  const params = useMemo(() => ({ projectIds: key === '' ? [] : key.split(',') }), [key])

  if (params.projectIds.length === 0) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <EmptyState
          className="w-full max-w-xl"
          icon={<GitMerge className="size-8" strokeWidth={1.5} aria-hidden="true" />}
          title="Nothing to plan yet"
          description="The timeline draws the tasks of the projects that have dependencies. Create a dependency between two tasks of a project, and they appear here."
        />
      </div>
    )
  }

  return (
    <div className="h-full min-w-0 overflow-y-auto p-4">
      <Gantt
        key={version}
        params={params}
        scale={scale}
        onScaleChange={setScale}
        filters={filters}
        onFiltersChange={setFilters}
        onOpenTask={setOpenTaskId}
      />
      <TaskDrawer taskId={openTaskId} open={openTaskId !== null} onClose={() => setOpenTaskId(null)} onUpdated={() => setVersion((value) => value + 1)} />
    </div>
  )
}
