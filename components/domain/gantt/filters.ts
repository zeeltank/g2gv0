/**
 * THE FILTERS OF THE GANTT (the frozen interface of Docs/support-projects/briefs/B2-split.md): controlled by the host so that it can keep them in the URL.
 *
 * Kept in their own file so the toolbar, the controller and the view can all name the type without importing each other.
 */

import type { GanttFeedParams } from '@/types/support-projects'

export interface GanttFilters {
  /** The server's ids as text; [] = everybody. */
  assigneeIds: string[]
  /** The server's words (for example 'PENDING'); [] = all. */
  statuses: string[]
  /** One department's tasks; null = all. */
  departmentId: string | null
}

export const NO_GANTT_FILTERS: GanttFilters = { assigneeIds: [], statuses: [], departmentId: null }

/** How many of the three filters are narrowing the chart: the number on the Filters button. A group counts once however many values are chosen in it. */
export function activeFilterCount(filters: GanttFilters): number {
  return (filters.assigneeIds.length > 0 ? 1 : 0) + (filters.statuses.length > 0 ? 1 : 0) + (filters.departmentId !== null && filters.departmentId !== '' ? 1 : 0)
}

/** The list with the value in it, or without it if it was there. Order of choosing is kept. */
export function toggled(list: readonly string[], value: string): string[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value]
}

/**
 * The query the feed is asked: what the host asked for, narrowed by the filters. A filter that is empty leaves the host's own value alone (a host may pin a department or a status
 * itself); a filter that is set replaces it. The result carries nothing the person did not choose.
 */
export function mergeFilters(params: GanttFeedParams, filters: GanttFilters): GanttFeedParams {
  const merged: GanttFeedParams = { ...params }
  if (filters.assigneeIds.length > 0) merged.assigneeIds = [...filters.assigneeIds]
  if (filters.statuses.length > 0) merged.statuses = [...filters.statuses]
  if (filters.departmentId !== null && filters.departmentId !== '') merged.departmentId = filters.departmentId
  return merged
}
