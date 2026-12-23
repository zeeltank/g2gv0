'use client'

import { useRef, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { Day } from '@/lib/gantt/dates'
import { SCALES, type GanttScale } from '@/lib/gantt/scale'
import { cn } from '@/lib/utils'
import { filterChips, type FilterNames } from './filter-chips'
import { NO_GANTT_FILTERS, type GanttFilters } from './filters'
import type { GanttPerson, GanttScopeOption } from './gantt-controller'
import { CountPill, GanttFiltersPopover, type GanttFilterFeatures } from './gantt-filters-popover'
import type { DepartmentOption } from './use-filter-options'

export type { DepartmentOption }

/**
 * THE TOOLBAR (the approved mock-up, and the Task Calendar's own toolbar for the pieces it already has), in ONE row that wraps on a narrow screen: the scale as a segmented group, Today, Earlier and
 * Later, the Filters button with the number of filters that are narrowing the chart, one chip for each filter that is set (and "Clear" beside them, only then), a quiet "Saving" text, the
 * Unscheduled toggle with its count, and the host's buttons at the right end.
 *
 * Every control is a real button or a native input with a name; the segmented group says which scale is on with `aria-pressed` and with the filled segment (never by colour alone). A chip is the
 * words of the filter and a button that removes it; its colour is the quiet border of the toolbar's own buttons.
 */

const SCALE_WORDS: Record<GanttScale, string> = { day: 'Day', week: 'Week', month: 'Month' }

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
  /** Which filters beyond Assignee, Status and Department this host offers. */
  features?: GanttFilterFeatures
  people: readonly GanttPerson[]
  /** null while they have not been asked for; the select is left out when they cannot be read. */
  departments: readonly DepartmentOption[] | null
  projects?: readonly GanttScopeOption[]
  projectsCapped?: boolean
  workstreams?: readonly GanttScopeOption[]
  /** The server's today and the window it drew, for the date presets and their hint. */
  today?: Day | null
  appliedRange?: { startDay: Day | null; endDay: Day | null } | null
  /** The names the chips say, by id. */
  chipNames?: FilterNames
  onFiltersOpen: () => void
  onSearchProjects?: (text: string) => void
  unscheduledCount: number
  trayOpen: boolean
  trayId: string
  onToggleTray: () => void
  savingText: string | null
  actions?: ReactNode
}

const NO_NAMES: FilterNames = { projects: new Map(), workstreams: new Map(), people: new Map(), departments: new Map() }

export function GanttToolbar(props: GanttToolbarProps) {
  const { scale, onScaleChange, onToday, onEarlier, onLater, canEarlier, canLater, unscheduledCount, trayOpen, trayId, onToggleTray, savingText, actions } = props
  const chips = filterChips(props.filters, props.chipNames ?? NO_NAMES, props.today ?? undefined)
  const filtersButton = useRef<HTMLButtonElement>(null)
  // A chip that is removed takes its button with it, and keyboard focus with the button: it goes back to Filters, the one control that always stays.
  const change = (next: GanttFilters) => {
    props.onFiltersChange(next)
    filtersButton.current?.focus()
  }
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
      <GanttFiltersPopover
        filters={props.filters}
        onFiltersChange={props.onFiltersChange}
        features={props.features}
        people={props.people}
        departments={props.departments}
        projects={props.projects ?? []}
        projectsCapped={props.projectsCapped ?? false}
        workstreams={props.workstreams ?? []}
        today={props.today ?? null}
        appliedRange={props.appliedRange ?? null}
        onOpen={props.onFiltersOpen}
        onSearchProjects={props.onSearchProjects ?? (() => {})}
        triggerRef={filtersButton}
      />
      {chips.length > 0 && (
        <div role="group" aria-label="Active filters" className="flex flex-wrap items-center gap-2">
          {chips.map((chip) => (
            <span key={chip.field} data-gantt-chip={chip.field} title={chip.title} className="inline-flex h-7 max-w-[18rem] items-center gap-0.5 rounded-md border border-border bg-muted/40 pl-2 pr-0.5 text-xs text-foreground">
              <span className="min-w-0 truncate">{chip.text}</span>
              <button
                type="button"
                aria-label={chip.removeLabel}
                onClick={() => change(chip.clear(props.filters))}
                className="grid size-6 shrink-0 touch-manipulation place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
              >
                <X className="size-4" strokeWidth={1.5} aria-hidden="true" />
              </button>
            </span>
          ))}
          <Button variant="ghost" size="sm" aria-label="Clear all filters" onClick={() => change(NO_GANTT_FILTERS)}>
            Clear
          </Button>
        </div>
      )}
      {savingText !== null && (
        <span aria-hidden="true" data-gantt-saving className="text-xs text-muted-foreground">
          {savingText}
        </span>
      )}
      <span className="flex-1" />
      <Button variant="outline" disabled={unscheduledCount === 0} aria-expanded={trayOpen} aria-controls={unscheduledCount > 0 ? trayId : undefined} onClick={onToggleTray}>
        Unscheduled
        <CountPill value={unscheduledCount} />
      </Button>
      {actions}
    </div>
  )
}
