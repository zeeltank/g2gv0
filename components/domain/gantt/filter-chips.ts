/**
 * THE CHIPS OF THE ACTIVE FILTERS (pure: no React, no DOM).
 *
 * One chip per filter that is set and none for one that is not, each with the words it is read by, a title with the whole list, and the filters with just that one cleared. The chip names what is
 * chosen ("Person: Ravi Shah, Mira Patel"), never a bare count, and a name that is not known yet (the list has not arrived) is said as what it is ("Project 12"), not left out.
 */

import { civilFromDays, formatSpan, parseDay } from '@/lib/gantt/dates'
import { LENS_WORDS, foldedStatuses, hasRange, listOf, type GanttFilters } from './filters'
import { STATUS_FILTER_OPTIONS } from './status'

export type FilterField = 'project' | 'workstream' | 'person' | 'type' | 'status' | 'department' | 'dates'

export interface FilterNames {
  projects: ReadonlyMap<string, string>
  workstreams: ReadonlyMap<string, string>
  people: ReadonlyMap<string, string>
  departments: ReadonlyMap<string, string>
}

export interface FilterChip {
  field: FilterField
  /** What the chip says: "Project: Alpha, Beta". */
  text: string
  /** Every value, for the title and for a screen reader. */
  title: string
  /** The name of the button that removes it: "Remove the Project filter". */
  removeLabel: string
  clear: (filters: GanttFilters) => GanttFilters
}

/** The first two values by name, then how many more. */
function brief(values: readonly string[]): string {
  if (values.length <= 2) return values.join(', ')
  return `${values[0]}, ${values[1]} +${values.length - 2}`
}

function named(ids: readonly string[], names: ReadonlyMap<string, string>, fallback: string): string[] {
  return ids.map((id) => names.get(id) ?? `${fallback} ${id}`)
}

function chip(field: FilterField, label: string, values: readonly string[], clear: FilterChip['clear']): FilterChip {
  return { field, text: `${label}: ${brief(values)}`, title: `${label}: ${values.join(', ')}`, removeLabel: `Remove the ${label} filter`, clear }
}

export function dateRangeText(from: string | null, to: string | null, referenceYear?: number): string {
  const a = from === null ? null : parseDay(from)
  const b = to === null ? null : parseDay(to)
  if (a !== null && b !== null) return formatSpan(a, b, referenceYear)
  if (a !== null) return `From ${formatSpan(a, a, referenceYear)}`
  if (b !== null) return `Until ${formatSpan(b, b, referenceYear)}`
  return ''
}

/** The chips of the filters that are set, in the order the filters are listed in the popover. `today` gives the year a date is written without. */
export function filterChips(filters: GanttFilters, names: FilterNames, today?: number): FilterChip[] {
  const chips: FilterChip[] = []
  const referenceYear = today === undefined ? undefined : civilFromDays(today).year

  const projects = listOf(filters.projectIds)
  if (projects.length > 0) chips.push(chip('project', 'Project', named(projects, names.projects, 'Project'), (f) => ({ ...f, projectIds: [] })))

  const workstreams = listOf(filters.workstreamIds)
  if (workstreams.length > 0) chips.push(chip('workstream', 'Workstream', named(workstreams, names.workstreams, 'Workstream'), (f) => ({ ...f, workstreamIds: [] })))

  if (filters.assigneeIds.length > 0) chips.push(chip('person', 'Person', named(filters.assigneeIds, names.people, 'Person'), (f) => ({ ...f, assigneeIds: [] })))

  const lenses = listOf(filters.types)
  if (lenses.length > 0) chips.push(chip('type', 'Type', lenses.map((lens) => LENS_WORDS[lens]), (f) => ({ ...f, types: [] })))

  if (filters.statuses.length > 0) {
    const words = foldedStatuses(filters.statuses).map((status) => STATUS_FILTER_OPTIONS.find((item) => item.value === status)?.label ?? status)
    chips.push(chip('status', 'Status', words, (f) => ({ ...f, statuses: [] })))
  }

  if (filters.departmentId !== null && filters.departmentId !== '') {
    chips.push(chip('department', 'Department', [names.departments.get(filters.departmentId) ?? `Department ${filters.departmentId}`], (f) => ({ ...f, departmentId: null })))
  }

  if (hasRange(filters)) {
    const text = dateRangeText(filters.from ?? null, filters.to ?? null, referenceYear)
    chips.push({ field: 'dates', text: `Dates: ${text}`, title: `Dates: ${text}`, removeLabel: 'Remove the Dates filter', clear: (f) => ({ ...f, from: null, to: null }) })
  }
  return chips
}
