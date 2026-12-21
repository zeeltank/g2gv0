'use client'

import { useMemo, useState, type ReactNode } from 'react'
import { SlidersHorizontal, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DatePicker } from '@/components/ui/date-picker'
import { SearchInput } from '@/components/ui/search-input'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import {
  EMPTY_FILTERS,
  MODE_OPTIONS,
  OUTCOME_OPTIONS,
  activeFilterChips,
  clearFilters,
  dateToDayString,
  setDateFilter,
} from '@/lib/audit/format'
import { actionsForView, type ModuleView } from '@/lib/audit/module-view'
import type { AuditFacets, AuditFilters } from '@/services/audit'
import { AuditPersonFilter } from './audit-person-filter'

const CENTRAL_VIEW: ModuleView = { state: 'none' }

/** The module the list is about, with the one way out of it. Beside it the list is that module's records only; "All modules" is the whole log again. */
function ModuleChip({ name, onClear }: { name: string; onClear: () => void }) {
  return (
    // 32px tall like every control beside it (Filters, Reset, Refresh); the accent is the one that marks a selection, and it is the only one on the bar.
    <div role="group" aria-label="Module view" className="inline-flex h-8 max-w-full items-center gap-1 rounded-lg border border-primary/30 bg-primary/10 pl-3 pr-1 text-sm font-medium text-foreground">
      <span className="min-w-0 truncate">{name}</span>
      <button
        type="button"
        onClick={onClear}
        className="inline-flex h-6 shrink-0 items-center rounded-md px-2 text-xs font-normal text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        All modules
      </button>
    </div>
  )
}

/** A date picker hands back a Date; the query wants `YYYY-MM-DD`, the day the person clicked. */
function dayOf(picked: Date | string | undefined): string {
  if (!picked) return ''

  return typeof picked === 'string' ? picked.slice(0, 10) : dateToDayString(picked)
}

function Field({ label, htmlFor, children }: { label: string; htmlFor?: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      {htmlFor ? (
        <label htmlFor={htmlFor} className="text-xs text-muted-foreground">
          {label}
        </label>
      ) : (
        <span className="text-xs text-muted-foreground">{label}</span>
      )}
      {children}
    </div>
  )
}

export interface AuditFilterBarProps {
  filters: AuditFilters
  onChange: (next: AuditFilters) => void
  /** What the module and action lists offer. Null while loading, or when this viewer may not read them. */
  facets: AuditFacets | null
  /** Show the module and action lists. Off for a viewer who cannot read the facets. */
  showModuleAndAction?: boolean
  /** Show the person filter. Off in "My activity": it is always me. */
  showPerson?: boolean
  /** Controls that sit at the right end of the toolbar (refresh, export). */
  actions?: ReactNode
  /** The module view the list is in. Absent or `none`: the central log, with the module list as before. */
  view?: ModuleView
  /** Makes the control ids unique when two bars are on one page. */
  idPrefix: string
}

/**
 * The filter bar: dates, module, action, person, who did it (a person or automatic), outcome and a search box, then one removable chip per active filter.
 *
 * Under 768 px the controls fold behind a "Filters" button (it says how many are set), so the list is the first thing on a phone. The fold is plain markup, not a
 * dialog: a person search inside a dialog hits the repo's known duplicate focus-scope trap, and a disclosure needs none of that.
 */
export function AuditFilterBar({
  filters,
  onChange,
  facets,
  showModuleAndAction = true,
  showPerson = true,
  actions,
  view = CENTRAL_VIEW,
  idPrefix,
}: AuditFilterBarProps) {
  const [open, setOpen] = useState(false)
  const scope = view.state === 'ready' ? view.scope : null
  const chips = useMemo(
    () => activeFilterChips(filters, { modules: facets?.modules, actions: facets?.actions, sections: scope?.sections }),
    [filters, facets, scope],
  )

  const moduleOptions = useMemo(
    () => [{ value: '', label: 'All modules' }, ...(facets?.modules ?? []).map((module) => ({ value: module.key, label: module.name }))],
    [facets],
  )

  // Inside a module view the list's own parts replace the central module list, and only a module with more than one part has anything to choose.
  const sectionOptions = useMemo(
    () => [{ value: '', label: 'All sections' }, ...(scope?.sections ?? []).map((section) => ({ value: section.key, label: section.name }))],
    [scope],
  )

  const actionOptions = useMemo(
    () => [
      { value: '', label: 'All actions' },
      ...actionsForView(facets?.actions ?? [], filters, view).map((action) => ({ value: action.type, label: action.label })),
    ],
    [facets, filters, view],
  )

  const panelId = `${idPrefix}-filters`

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          className="md:hidden"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((current) => !current)}
        >
          <SlidersHorizontal className="size-4" aria-hidden="true" />
          Filters{chips.length > 0 ? ` (${chips.length})` : ''}
        </Button>

        {scope && <ModuleChip name={scope.name} onClear={() => onChange({ ...filters, scope: '', section: '' })} />}
        {view.state === 'resolving' && <Skeleton role="status" aria-label="Loading the module" className="h-8 w-40 rounded-lg" />}

        <div className="ml-auto flex flex-wrap items-center gap-2">
          {chips.length > 0 && (
            // Reset clears what was chosen here; the module the person is working in stays until "All modules".
            <Button type="button" variant="ghost" onClick={() => onChange({ ...EMPTY_FILTERS, scope: filters.scope })}>
              Reset
            </Button>
          )}
          {actions}
        </div>
      </div>

      <div id={panelId} className={cn('grid gap-4 sm:grid-cols-2 lg:grid-cols-4', !open && 'max-md:hidden')}>
        <Field label="From" htmlFor={`${idPrefix}-from`}>
          <DatePicker
            id={`${idPrefix}-from`}
            value={filters.from || undefined}
            onChange={(picked) => onChange(setDateFilter(filters, 'from', dayOf(picked)))}
            placeholder="Any date"
            fromYear={2020}
            toYear={new Date().getFullYear()}
          />
        </Field>

        <Field label="To" htmlFor={`${idPrefix}-to`}>
          <DatePicker
            id={`${idPrefix}-to`}
            value={filters.to || undefined}
            onChange={(picked) => onChange(setDateFilter(filters, 'to', dayOf(picked)))}
            placeholder="Any date"
            fromYear={2020}
            toYear={new Date().getFullYear()}
          />
        </Field>

        {showModuleAndAction && (
          <>
            {scope ? (
              scope.sections.length > 1 && (
                <Field label="Section">
                  <Select
                    aria-label="Section"
                    value={filters.section}
                    options={sectionOptions}
                    onChange={(section) => {
                      // An action belongs to one section: keep it only if it is still on offer.
                      const stays = actionsForView(facets?.actions ?? [], { module: '', section }, view).some((action) => action.type === filters.action)
                      onChange({ ...filters, section, action: stays ? filters.action : '' })
                    }}
                  />
                </Field>
              )
            ) : (
              view.state !== 'resolving' && (
                <Field label="Module">
                  <Select
                    aria-label="Module"
                    value={filters.module}
                    options={moduleOptions}
                    disabled={!facets}
                    onChange={(module) => {
                      // An action belongs to one module: keep it only if it still does.
                      const keep = facets?.actions.find((action) => action.type === filters.action)?.module === module
                      onChange({ ...filters, module, action: keep ? filters.action : '' })
                    }}
                  />
                </Field>
              )
            )}

            <Field label="Action">
              <Select
                aria-label="Action"
                value={filters.action}
                options={actionOptions}
                disabled={!facets}
                onChange={(action) => onChange({ ...filters, action })}
              />
            </Field>
          </>
        )}

        {showPerson && (
          <Field label="Person" htmlFor={`${idPrefix}-person`}>
            <AuditPersonFilter id={`${idPrefix}-person`} value={filters.person} onChange={(person) => onChange({ ...filters, person })} />
          </Field>
        )}

        <Field label="Done by">
          <Select
            aria-label="Done by"
            value={filters.mode}
            options={MODE_OPTIONS}
            onChange={(mode) => onChange({ ...filters, mode: mode as AuditFilters['mode'] })}
          />
        </Field>

        <Field label="Outcome">
          <Select
            aria-label="Outcome"
            value={filters.outcome}
            options={OUTCOME_OPTIONS}
            onChange={(outcome) => onChange({ ...filters, outcome: outcome as AuditFilters['outcome'] })}
          />
        </Field>

        <Field label="Search" htmlFor={`${idPrefix}-search`}>
          <SearchInput
            id={`${idPrefix}-search`}
            value={filters.q}
            placeholder="A name or a word…"
            autoComplete="off"
            onChange={(event) => onChange({ ...filters, q: event.target.value })}
          />
        </Field>
      </div>

      {chips.length > 0 && (
        <ul aria-label="Active filters" className="flex flex-wrap gap-2">
          {chips.map((chip) => (
            <li
              key={chip.id}
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-muted py-0.5 pl-3 pr-0.5 text-xs text-foreground"
            >
              {chip.label}
              <button
                type="button"
                aria-label={`Remove filter: ${chip.label}`}
                onClick={() => onChange(clearFilters(filters, chip.clears))}
                className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="size-3" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
