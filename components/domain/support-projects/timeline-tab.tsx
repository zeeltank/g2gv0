'use client'

/**
 * The Timeline tab of a Support Project: the shared Gantt, fed from the one feed endpoint with `params={{ projectId }}`.
 *
 * The Gantt is data-owning (it fetches, keeps the moves in flight, saves each drag and announces the result); this tab only hosts it. What the host adds: the scale and the filters live in the ADDRESS
 * (`?scale=month&people=12&status=pending`), so a link opens the same view; "+ Task" and "Link ticket" sit at the right end of the Gantt's own toolbar; the product's task panel opens when a task is
 * chosen; and an empty project says what to do first. An archived project is shown with every move refused and the reason said.
 */

import { useCallback, useMemo } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { CalendarDays, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import type { GanttFilters, GanttScale } from '@/components/domain/gantt'
import type { SupportProjectDetail } from '@/types/support-projects'
import { CONTROL_TOUCH } from './look'
import { LinkTicketButton } from './link-ticket-popover'
import type { Notice } from './notices'
import type { DetailParts } from './parts'
import { linkReason } from './tickets-tab'
import { readTimeline, writeTimeline } from './timeline-url'

export const ARCHIVED_DATES_REASON = 'This project is archived, so its dates cannot be changed.'

export function TimelineTab({ project, version, canLink, archived, parts, onNewTask, onOpenTask, onChanged, notify }: {
  project: SupportProjectDetail
  /** Changes when something elsewhere on the page changed the tasks: the Gantt then asks the server again. */
  version: number
  canLink: boolean
  archived: boolean
  parts: DetailParts
  onNewTask: () => void
  onOpenTask: (taskId: string) => void
  onChanged: () => void
  notify: (notice: Notice) => void
}) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const { scale, filters } = readTimeline(searchParams)
  const projectId = String(project.id)
  // One object for as long as the project is the same: a new one on every render would make the Gantt ask the server again on every render.
  const params = useMemo(() => ({ projectId }), [projectId])

  const write = useCallback((next: { scale: GanttScale; filters: GanttFilters }) => {
    const qs = writeTimeline(new URLSearchParams(searchParams.toString()), next).toString()
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
  }, [router, pathname, searchParams])

  const addTask = (
    <Button type="button" className={CONTROL_TOUCH} onClick={onNewTask} aria-label="Add a task">
      <Plus className="size-4" strokeWidth={1.5} aria-hidden="true" />
      Task
    </Button>
  )
  const link = (
    <LinkTicketButton
      projectId={projectId}
      organisationName={project.customer?.name ?? null}
      disabledReason={linkReason(canLink, archived)}
      onLinked={(message) => { notify({ tone: 'success', text: message }); onChanged() }}
    />
  )

  return (
    <div className="min-w-0 space-y-3 pt-4">
      <parts.Gantt
        key={version}
        params={params}
        scale={scale}
        onScaleChange={(next) => write({ scale: next, filters })}
        filters={filters}
        onFiltersChange={(next) => write({ scale, filters: next })}
        onOpenTask={onOpenTask}
        readOnlyReason={archived ? ARCHIVED_DATES_REASON : undefined}
        actions={<>{link}{addTask}</>}
        empty={(
          <EmptyState
            icon={<CalendarDays className="size-8" strokeWidth={1.5} aria-hidden="true" />}
            title="No tasks on the timeline yet"
            description="Add the first task, then drag its bar to plan it. A task with no date waits in the Unscheduled tray until you give it a day."
            action={<div className="flex flex-wrap items-center justify-center gap-2">{addTask}{link}</div>}
          />
        )}
      />
    </div>
  )
}
