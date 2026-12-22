'use client'

import { useMemo, type ReactNode } from 'react'
import type { GanttFeedParams, GanttLens } from '@/types/gantt'
import { listOf, type GanttFilters } from './filters'
import type { GanttFilterFeatures } from './gantt-filters-popover'
import { GanttView } from './gantt-view'
import type { TimelineState } from './timeline-url'

/**
 * THE TWO TIMELINES OF PROJECT MANAGEMENT, as one component that takes its state from outside (`ProjectTimeline` and `PortfolioTimeline` give it the address; a test gives it a variable).
 *
 *   project     one project: `project_id`, and the milestones, dependencies and events that go with its tasks. The Project filter is
 *               not offered (the page is the project); Workstream is, always. Tasks of no project do not belong to a project, so the Personal lens is not offered either.
 *   portfolio   every project the person may see (`all_visible=1`) with the tasks of no project under a header for each person, and the events of the projects. The server picks the window
 *               (30 days back to 120 ahead) when none is chosen, and the toolbar says which. Workstream is offered once a project is chosen.
 *
 * Both draw with `GanttView` unchanged: the same drag, resize, keys, tray, conflict choice and folding.
 */

export type TimelineMode = 'project' | 'portfolio'

const ALL_LENSES: readonly GanttLens[] = ['project', 'personal', 'assigned', 'ticket', 'event', 'milestone']
const PROJECT_LENSES: readonly GanttLens[] = ['project', 'assigned', 'ticket', 'event', 'milestone']

export const PROJECT_FEATURES: GanttFilterFeatures = { workstreams: 'always', types: PROJECT_LENSES, dates: true }
export const PORTFOLIO_FEATURES: GanttFilterFeatures = { projects: true, workstreams: 'with-project', types: ALL_LENSES, dates: true }

/** What a one-project timeline asks for beside the project: the server's default two, written out so the request says what it wants. Events join it when the Events lens is chosen (`mergeFilters`). */
const PROJECT_INCLUDE = ['milestones', 'dependencies', 'events'] as const
const PORTFOLIO_INCLUDE = ['milestones', 'dependencies', 'unfiled', 'events'] as const

/** The feed query of a timeline, before the filters narrow it. */
export function timelineParams(mode: TimelineMode, projectId: string | null): GanttFeedParams {
  if (mode === 'project') return { projectId: projectId ?? undefined, include: [...PROJECT_INCLUDE] }
  return { allVisible: true, include: [...PORTFOLIO_INCLUDE] }
}

/** On a one-project timeline a project chosen in a stale address is not a filter: the page is the project. */
function withoutProjects(filters: GanttFilters): GanttFilters {
  return listOf(filters.projectIds).length === 0 ? filters : { ...filters, projectIds: [] }
}

export interface TimelineBodyProps {
  mode: TimelineMode
  /** The project of a `project` timeline. */
  projectId?: string
  state: TimelineState
  onStateChange: (state: TimelineState) => void
  onOpenTask?: (taskId: string) => void
  /** A host button for the toolbar's right end ("+ Task"). */
  actions?: ReactNode
  /** Shown instead of the chart when there is nothing to draw. */
  empty?: ReactNode
  /** Changes when something on the page changed the tasks: the timeline then asks the server again. */
  version?: number | string
  readOnlyReason?: string
  /** Take all the height the parent leaves, the chart scrolling inside itself (see `GanttView`). */
  fill?: boolean
  className?: string
}

function noop(): void {}

export function TimelineBody({ mode, projectId, state, onStateChange, onOpenTask, actions, empty, version, readOnlyReason, fill, className }: TimelineBodyProps) {
  // One object for as long as the project is the same: a new one on every render would be read as a new query.
  const params = useMemo(() => timelineParams(mode, projectId === undefined ? null : String(projectId)), [mode, projectId])
  const filters = mode === 'project' ? withoutProjects(state.filters) : state.filters
  return (
    <GanttView
      key={version}
      params={params}
      scale={state.scale}
      onScaleChange={(scale) => onStateChange({ scale, filters: state.filters })}
      filters={filters}
      onFiltersChange={(next) => onStateChange({ scale: state.scale, filters: next })}
      filterFeatures={mode === 'project' ? PROJECT_FEATURES : PORTFOLIO_FEATURES}
      onOpenTask={onOpenTask ?? noop}
      actions={actions}
      empty={empty}
      readOnlyReason={readOnlyReason}
      fill={fill}
      className={className}
    />
  )
}
