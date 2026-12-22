'use client'

import { useId, useState, type Ref } from 'react'
import { Check, SlidersHorizontal } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { SearchInput } from '@/components/ui/search-input'
import { civilFromDays, formatSpan, type Day } from '@/lib/gantt/dates'
import type { GanttLens } from '@/types/gantt'
import { NO_GANTT_FILTERS, RANGE_PRESETS, activeFilterCount, listOf, presetOf, presetRange, statusIsOn, toggled, toggledStatus, withRange, LENS_OPTIONS, type GanttFilters } from './filters'
import type { GanttPerson, GanttScopeOption } from './gantt-controller'
import { STATUS_FILTER_OPTIONS } from './status'
import type { DepartmentOption } from './use-filter-options'

/**
 * THE FILTERS POPOVER: one button, "Filters (n)", and what it opens.
 *
 * Which fields it offers is the host's choice (`features`), so a host written before the merge (the Dependencies screen) still gets the three it had: Assignee, Status and Department. The merged
 * Gantt asks for the rest: Type, Status, Date range, Project, Workstream and Person, in that order, the short lists first so the long ones (a search box, a scrolling list) end the popover.
 *
 * Every list is a group of native check boxes with a name, in a `fieldset` with a legend; nothing is chosen by colour. The department list is a native `<select>` (the app's own Select opens a portal
 * that a popover reads as "outside" and closes on). The date range is two native date fields, which read and write `yyyy-MM-dd` and nothing else, and two presets.
 */

const CHECK = 'size-4 shrink-0 cursor-pointer accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
const OPTION = 'flex min-h-6 cursor-pointer touch-manipulation items-center gap-2 rounded-md py-0.5 text-sm'
const LEGEND = 'text-xs font-medium text-muted-foreground'
/** One field of the popover: a quiet rule above every field but the first, so that seven short lists read as seven things and not as one long one. */
const FIELD = 'space-y-1.5 border-t border-border/60 pt-3 first:border-t-0 first:pt-0'

/** Which fields the popover offers beyond the three every host has. */
export interface GanttFilterFeatures {
  /** A list of projects to choose from (the portfolio timeline). */
  projects?: boolean
  /** `always` on a timeline that is one project; `with-project` offers it once a project is chosen. */
  workstreams?: 'always' | 'with-project'
  /** The lenses on offer; none, no Type field. */
  types?: readonly GanttLens[]
  /** The from and to dates and their presets. */
  dates?: boolean
}

export interface GanttFiltersPopoverProps {
  filters: GanttFilters
  onFiltersChange: (filters: GanttFilters) => void
  features?: GanttFilterFeatures
  people: readonly GanttPerson[]
  /** null while they have not been asked for; the select is left out when they cannot be read. */
  departments: readonly DepartmentOption[] | null
  projects: readonly GanttScopeOption[]
  projectsCapped: boolean
  workstreams: readonly GanttScopeOption[]
  /** The server's today, for the presets; null before the first answer. */
  today: Day | null
  /** What the server drew when no range was asked for, to say so under the date fields. */
  appliedRange: { startDay: Day | null; endDay: Day | null } | null
  onOpen: () => void
  onSearchProjects: (text: string) => void
  /** The Filters button, so that the toolbar can give focus back to it when the chip that had it is removed. */
  triggerRef?: Ref<HTMLButtonElement>
}

/** A search box over a list of check boxes. The chosen ones are always on the list, searched or not, so a choice cannot disappear from view. */
function PickList({
  legend,
  items,
  chosen,
  onToggle,
  searchable,
  onSearch,
  empty,
  hint,
}: {
  legend: string
  items: ReadonlyArray<{ id: string; name: string }>
  chosen: readonly string[]
  onToggle: (id: string) => void
  searchable?: boolean
  onSearch?: (text: string) => void
  empty: string
  /** One line under the list: why it is cut, or what to do first. */
  hint?: string
}) {
  const [query, setQuery] = useState('')
  const needle = query.trim().toLowerCase()
  const known = new Set(items.map((item) => item.id))
  // A choice whose name is not known yet (an address that arrived before the list) is still shown, as what it is.
  const all = [...items, ...chosen.filter((id) => !known.has(id)).map((id) => ({ id, name: `${legend} ${id}` }))]
  const shown = all.filter((item) => chosen.includes(item.id) || needle === '' || item.name.toLowerCase().includes(needle))
  return (
    <fieldset className={FIELD}>
      <legend className={LEGEND}>{legend}</legend>
      {searchable && (
        <SearchInput
          size="sm"
          name={`search-${legend.toLowerCase()}`}
          autoComplete="off"
          spellCheck={false}
          aria-label={`Search ${legend.toLowerCase()}`}
          placeholder="Search…"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            onSearch?.(event.target.value)
          }}
        />
      )}
      {all.length === 0 ? (
        <p className="text-pretty text-sm text-muted-foreground">{empty}</p>
      ) : shown.length === 0 ? (
        <p className="text-sm text-muted-foreground">No match for that search.</p>
      ) : (
        <div className="max-h-36 space-y-0.5 overflow-y-auto overscroll-contain">
          {shown.map((item) => (
            <label key={item.id} className={OPTION}>
              <input type="checkbox" className={CHECK} checked={chosen.includes(item.id)} onChange={() => onToggle(item.id)} />
              <span className="min-w-0 truncate" title={item.name}>
                {item.name}
              </span>
            </label>
          ))}
        </div>
      )}
      {hint && <p className="text-pretty text-xs text-muted-foreground">{hint}</p>}
    </fieldset>
  )
}

/** The number on a button: the filters that are on, the tasks that wait. A dark pill with a word beside it, never a colour that has to be guessed. */
export function CountPill({ value }: { value: number }) {
  return <span className="inline-grid h-5 min-w-5 place-items-center rounded-full bg-foreground px-1.5 text-xs font-medium tabular-nums text-background">{value}</span>
}

export function GanttFiltersPopover(props: GanttFiltersPopoverProps) {
  const { filters, onFiltersChange, features = {}, people, departments, projects, projectsCapped, workstreams, today, appliedRange, onOpen, onSearchProjects, triggerRef } = props
  const count = activeFilterCount(filters)
  const known = departments?.some((department) => department.id === filters.departmentId) ?? false
  const projectIds = listOf(filters.projectIds)
  const workstreamIds = listOf(filters.workstreamIds)
  const lenses = listOf(filters.types)
  const set = (change: Partial<GanttFilters>) => onFiltersChange({ ...filters, ...change })
  const dateId = useId()
  const todayDay = today ?? undefined
  const activePreset = presetOf(filters, todayDay)
  const year = today === null ? undefined : civilFromDays(today).year

  // The workstreams on offer are those of the projects in scope: the ones chosen, or on a one-project timeline all that the feed has shown.
  const workstreamItems = workstreams.filter((item) => projectIds.length === 0 || (item.projectId !== null && projectIds.includes(item.projectId)))
  const offerWorkstreams = features.workstreams === 'always' || (features.workstreams === 'with-project' && projectIds.length > 0)

  return (
    <Popover onOpenChange={(open) => open && onOpen()}>
      <PopoverTrigger asChild>
        <Button ref={triggerRef} variant="outline" aria-label={count > 0 ? `Filters, ${count} applied` : 'Filters'}>
          <SlidersHorizontal className="size-4" strokeWidth={1.5} aria-hidden="true" />
          Filters
          {count > 0 && <CountPill value={count} />}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" aria-label="Filters" className="max-h-[min(72vh,36rem)] w-[min(20rem,calc(100vw-2rem))] space-y-3 overflow-y-auto overscroll-contain">
        {features.types && features.types.length > 0 && (
          <fieldset className={FIELD}>
            <legend className={LEGEND}>Type</legend>
            <div className="grid grid-cols-2 gap-x-3 gap-y-0.5">
              {LENS_OPTIONS.filter((option) => features.types?.includes(option.value)).map((option) => (
                <label key={option.value} className={OPTION}>
                  <input type="checkbox" className={CHECK} checked={lenses.includes(option.value)} onChange={() => set({ types: toggled(lenses, option.value) })} />
                  <span className="min-w-0 truncate">{option.label}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}

        <fieldset className={FIELD}>
          <legend className={LEGEND}>Status</legend>
          <div className="grid grid-cols-2 gap-x-3 gap-y-0.5">
            {STATUS_FILTER_OPTIONS.map((option) => (
              <label key={option.value} className={OPTION}>
                <input type="checkbox" className={CHECK} checked={statusIsOn(filters.statuses, option.value)} onChange={() => set({ statuses: toggledStatus(filters.statuses, option.value) })} />
                {option.label}
              </label>
            ))}
          </div>
        </fieldset>

        {features.dates && (
          <fieldset className={FIELD}>
            <legend className={LEGEND}>Date range</legend>
            <div className="grid grid-cols-2 gap-2">
              <label htmlFor={`${dateId}-from`} className="space-y-1 text-xs text-muted-foreground">
                From
                <Input id={`${dateId}-from`} name="from" autoComplete="off" type="date" size="sm" value={filters.from ?? ''} onChange={(event) => onFiltersChange(withRange(filters, { from: event.target.value === '' ? null : event.target.value }))} />
              </label>
              <label htmlFor={`${dateId}-to`} className="space-y-1 text-xs text-muted-foreground">
                To
                <Input id={`${dateId}-to`} name="to" autoComplete="off" type="date" size="sm" value={filters.to ?? ''} onChange={(event) => onFiltersChange(withRange(filters, { to: event.target.value === '' ? null : event.target.value }))} />
              </label>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {RANGE_PRESETS.map((preset) => (
                <Button
                  key={preset.value}
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-pressed={activePreset === preset.value}
                  className={activePreset === preset.value ? 'border-primary bg-primary/10' : undefined}
                  onClick={() => onFiltersChange(activePreset === preset.value ? withRange(filters, { from: null, to: null }) : withRange(filters, presetRange(preset.value, todayDay)))}
                >
                  {activePreset === preset.value && <Check className="size-4" strokeWidth={1.5} aria-hidden="true" />}
                  {preset.label}
                </Button>
              ))}
            </div>
            {(filters.from ?? null) === null && (filters.to ?? null) === null && appliedRange && appliedRange.startDay !== null && appliedRange.endDay !== null && (
              <p className="text-pretty text-xs text-muted-foreground">No range set: showing {formatSpan(appliedRange.startDay, appliedRange.endDay, year)}.</p>
            )}
          </fieldset>
        )}

        {features.projects && (
          <PickList
            legend="Project"
            items={projects}
            chosen={projectIds}
            onToggle={(id) => set({ projectIds: toggled(projectIds, id) })}
            searchable
            onSearch={onSearchProjects}
            empty="No projects to choose from yet."
            hint={projectsCapped ? 'Only the first 100 are listed. Type to search them all.' : undefined}
          />
        )}

        {offerWorkstreams && (
          <PickList
            legend="Workstream"
            items={workstreamItems}
            chosen={workstreamIds}
            onToggle={(id) => set({ workstreamIds: toggled(workstreamIds, id) })}
            empty="No workstreams on this timeline yet."
          />
        )}
        {features.workstreams === 'with-project' && projectIds.length === 0 && (
          <fieldset className={FIELD}>
            <legend className={LEGEND}>Workstream</legend>
            <p className="text-pretty text-xs text-muted-foreground">Choose a project to filter by its workstreams.</p>
          </fieldset>
        )}

        <PickList
          legend="Person"
          items={people}
          chosen={filters.assigneeIds}
          onToggle={(id) => set({ assigneeIds: toggled(filters.assigneeIds, id) })}
          searchable={people.length > 8}
          empty="No one has work on this timeline yet."
        />

        {departments !== null && departments.length > 0 && (
          <div className={FIELD}>
            <label htmlFor={`${dateId}-department`} className={`block ${LEGEND}`}>
              Department
            </label>
            <select
              id={`${dateId}-department`}
              value={filters.departmentId ?? ''}
              onChange={(event) => set({ departmentId: event.target.value === '' ? null : event.target.value })}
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

        <div className="flex justify-end border-t border-border/60 pt-3">
          <Button variant="ghost" size="sm" disabled={count === 0} onClick={() => onFiltersChange(NO_GANTT_FILTERS)}>
            Clear filters
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
