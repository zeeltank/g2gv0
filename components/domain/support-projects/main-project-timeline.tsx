'use client'

/**
 * A main project's Timeline with its Support Projects: the shared Gantt drawn with `params={{ projectId, includeChildren: true }}`, under the workstream timeline the Projects screen already has.
 *
 * The feed answers the main project's own work and, below it, each Support Project as a group with its tasks and tickets; the Gantt's own tree folds and unfolds each group. The section is absent for a
 * project that has none (nothing about a standard project changes), and one press folds the whole thing away. It keeps its scale and filters in the component: the Projects screen holds its open
 * project in memory and has no address of its own to keep them in.
 */

import { useEffect, useMemo, useState, type ComponentType } from 'react'
import { ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { GanttView, NO_GANTT_FILTERS, type GanttFilters, type GanttScale, type GanttViewProps } from '@/components/domain/gantt'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { supportProjectsService } from '@/services/support-projects'
import { cn } from '@/lib/utils'

export function MainProjectTimeline({ projectId, onOpenTask, Gantt = GanttView }: {
  projectId: string
  /** The Projects screen's own task panel opens (one task surface in the product). */
  onOpenTask: (taskId: string) => void
  /** The Gantt; the real one unless a test puts a stand-in here. */
  Gantt?: ComponentType<GanttViewProps>
}) {
  const context = useMemo(() => getLaravelContext(), [])
  const [has, setHas] = useState(false)
  const [open, setOpen] = useState(true)
  const [scale, setScale] = useState<GanttScale>('week')
  const [filters, setFilters] = useState<GanttFilters>(NO_GANTT_FILTERS)
  const params = useMemo(() => ({ projectId, includeChildren: true }), [projectId])

  useEffect(() => {
    let active = true
    queueMicrotask(() => {
      if (!active || !isLaravelContextReady(context)) return
      supportProjectsService.getImplementations(context, projectId)
        .then((response) => { if (active) setHas(response.data.summary.total > 0) })
        .catch(() => { /* no section: the workstream timeline above is all there is */ })
    })
    return () => { active = false }
  }, [context, projectId])

  if (!has) return null

  const id = `implementations-timeline-${projectId}`
  return (
    <section aria-label="Customer implementations on the timeline" className="mt-4 rounded-lg border border-border bg-card">
      <div className="flex items-center gap-3 px-4 py-3">
        <h2 className="text-base font-semibold tracking-tight text-foreground">Customer implementations</h2>
        <span className="grow" />
        <Button type="button" variant="ghost" size="sm" aria-expanded={open} aria-controls={id} onClick={() => setOpen((value) => !value)}>
          <ChevronRight className={cn('size-4 transition-transform motion-reduce:transition-none', open && 'rotate-90')} strokeWidth={1.5} aria-hidden="true" />
          {open ? 'Hide' : 'Show'}
        </Button>
      </div>
      {open && (
        <div id={id} className="min-w-0 border-t border-border p-3">
          <Gantt params={params} scale={scale} onScaleChange={setScale} filters={filters} onFiltersChange={setFilters} onOpenTask={onOpenTask} />
        </div>
      )}
    </section>
  )
}
