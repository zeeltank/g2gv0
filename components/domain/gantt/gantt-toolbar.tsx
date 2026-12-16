'use client'

import type { ReactNode } from 'react'
import { ChevronLeft, ChevronRight, Filter } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { SCALES, type GanttScale } from '@/lib/gantt/scale'
import { cn } from '@/lib/utils'
import { NO_GANTT_FILTERS, activeFilterCount, toggled, type GanttFilters } from './filters'
import type { GanttPerson } from './gantt-controller'
import { STATUS_FILTER_OPTIONS } from './status'

/**
 * THE TOOLBAR (the approved mock-up, and the Task Calendar's own toolbar for the pieces it already has): the scale as a segmented group, Today, Earlier and Later, a Filters popover with the
 * number of filters that are narrowing the chart, a quiet "Saving" text, the Unscheduled toggle with its count, and the host's buttons at the right end.
 *
 * Every control is a real button or a native input with a name; the segmented group says which scale is on with `aria-pressed` and with the filled segment (never by colour alone). The
 * department list is a native `<select>` (the app's own Select opens a portal that a popover reads as "outside" and closes on).
 */

const SCALE_WORDS: Record<GanttScale, string> = { day: 'Day', week: 'Week', month: 'Month' }

const CHECK = 'size-4 shrink-0 cursor-pointer accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

export interface DepartmentOption {
  id: string
  name: string
}

export interface GanttToolbarProps {
  scale: GanttScale
  onScaleChange: (scale: GanttScale) => void
  onToday: () => void
  onEarlier: () => void
  onLater: () => void
  canEarlier: boolean
  canLater: boolean
  filters: GanttFilters
  onFiltersChange: (filters: GanttFilters) => void
  people: readonly GanttPerson[]
  /** null while they have not been asked for; the select is left out when they cannot be read. */
  departments: readonly DepartmentOption[] | null
  onFiltersOpen: () => void
  unscheduledCount: number
  trayOpen: boolean
  trayId: string
  onToggleTray: () => void
  savingText: string | null
  actions?: ReactNode
}

function Count({ value, inverted }: { value: number; inverted?: boolean }) {
  return (
    <span className={cn('inline-grid h-[18px] min-w-[18px] place-items-center rounded-full px-1 text-[11px] font-medium tabular-nums', inverted ? 'bg-foreground text-background' : 'bg-foreground text-background')}>
      {value}
    </span>
  )
}

function FiltersPopover({ filters, onFiltersChange, people, departments, onFiltersOpen }: Pick<GanttToolbarProps, 'filters' | 'onFiltersChange' | 'people' | 'departments' | 'onFiltersOpen'>) {
  const count = activeFilterCount(filters)
  const known = departments?.some((department) => department.id === filters.departmentId) ?? false
  return (
    <Popover onOpenChange={(open) => open && onFiltersOpen()}>
      <PopoverTrigger asChild>
        <Button variant="outline" aria-label={count > 0 ? `Filters, ${count} applied` : 'Filters'}>
          <Filter className="size-4" strokeWidth={1.5} aria-hidden="true" />
          Filters
          {count > 0 && <Count value={count} />}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 space-y-4">
        <fieldset className="space-y-1.5">
          <legend className="text-xs font-medium text-muted-foreground">Assignee</legend>
          {people.length === 0 ? (
            <p className="text-sm text-muted-foreground">No one has work on this timeline yet.</p>
          ) : (
            <div className="max-h-40 space-y-0.5 overflow-y-auto">
              {people.map((person) => (
                <label key={person.id} className="flex min-h-6 cursor-pointer items-center gap-2 rounded-md py-0.5 text-sm">
                  <input type="checkbox" className={CHECK} checked={filters.assigneeIds.includes(person.id)} onChange={() => onFiltersChange({ ...filters, assigneeIds: toggled(filters.assigneeIds, person.id) })} />
                  <span className="min-w-0 truncate">{person.name}</span>
                </label>
              ))}
            </div>
          )}
        </fieldset>
        <fieldset className="space-y-1.5">
          <legend className="text-xs font-medium text-muted-foreground">Status</legend>
          <div className="space-y-0.5">
            {STATUS_FILTER_OPTIONS.map((option) => (
              <label key={option.value} className="flex min-h-6 cursor-pointer items-center gap-2 rounded-md py-0.5 text-sm">
                <input type="checkbox" className={CHECK} checked={filters.statuses.includes(option.value)} onChange={() => onFiltersChange({ ...filters, statuses: toggled(filters.statuses, option.value) })} />
                {option.label}
              </label>
            ))}
          </div>
        </fieldset>
        {departments !== null && departments.length > 0 && (
          <div className="space-y-1.5">
            <label htmlFor="gantt-filter-department" className="block text-xs font-medium text-muted-foreground">
              Department
            </label>
            <select
              id="gantt-filter-department"
              value={filters.departmentId ?? ''}
              onChange={(event) => onFiltersChange({ ...filters, departmentId: event.target.value === '' ? null : event.target.value })}
              className="h-8 w-full rounded-lg border border-input bg-background px-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="">All departments</option>
              {filters.departmentId !== null && !known && <option value={filters.departmentId}>Chosen department</option>}
              {departments.map((department) => (
                <option key={department.id} value={department.id}>
                  {department.name}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="flex justify-end">
          <Button variant="ghost" size="sm" disabled={count === 0} onClick={() => onFiltersChange(NO_GANTT_FILTERS)}>
            Clear filters
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}

export function GanttToolbar(props: GanttToolbarProps) {
  const { scale, onScaleChange, onToday, onEarlier, onLater, canEarlier, canLater, unscheduledCount, trayOpen, trayId, onToggleTray, savingText, actions } = props
  return (
    <div role="group" aria-label="Timeline controls" className="flex flex-wrap items-center gap-2">
      <div role="group" aria-label="Scale" className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5">
        {SCALES.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={scale === option}
            onClick={() => onScaleChange(option)}
            className={cn(
              'h-7 rounded-md px-3 text-xs font-medium transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              scale === option ? 'bg-card text-foreground shadow-sm ring-1 ring-border' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {SCALE_WORDS[option]}
          </button>
        ))}
      </div>
      <Button variant="outline" onClick={onToday}>
        Today
      </Button>
      <Button variant="ghost" size="icon" aria-label="Earlier" disabled={!canEarlier} onClick={onEarlier}>
        <ChevronLeft className="size-4" strokeWidth={1.5} aria-hidden="true" />
      </Button>
      <Button variant="ghost" size="icon" aria-label="Later" disabled={!canLater} onClick={onLater}>
        <ChevronRight className="size-4" strokeWidth={1.5} aria-hidden="true" />
      </Button>
      <FiltersPopover filters={props.filters} onFiltersChange={props.onFiltersChange} people={props.people} departments={props.departments} onFiltersOpen={props.onFiltersOpen} />
      {savingText !== null && (
        <span aria-hidden="true" data-gantt-saving className="text-xs text-muted-foreground">
          {savingText}
        </span>
      )}
      <span className="flex-1" />
      <Button variant="outline" disabled={unscheduledCount === 0} aria-expanded={trayOpen} aria-controls={unscheduledCount > 0 ? trayId : undefined} onClick={onToggleTray}>
        Unscheduled
        <Count value={unscheduledCount} />
      </Button>
      {actions}
    </div>
  )
}
