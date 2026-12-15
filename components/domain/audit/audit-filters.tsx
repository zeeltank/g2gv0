'use client'

import { useMemo, useState, type ReactNode } from 'react'
import { SlidersHorizontal, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DatePicker } from '@/components/ui/date-picker'
import { SearchInput } from '@/components/ui/search-input'
import { Select } from '@/components/ui/select'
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
import type { AuditFacets, AuditFilters } from '@/services/audit'
import { AuditPersonFilter } from './audit-person-filter'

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
  idPrefix,
}: AuditFilterBarProps) {
  const [open, setOpen] = useState(false)
  const chips = useMemo(() => activeFilterChips(filters, { modules: facets?.modules, actions: facets?.actions }), [filters, facets])

  const moduleOptions = useMemo(
    () => [{ value: '', label: 'All modules' }, ...(facets?.modules ?? []).map((module) => ({ value: module.key, label: module.name }))],
    [facets],
  )

  const actionOptions = useMemo(
    () => [
      { value: '', label: 'All actions' },
      ...(facets?.actions ?? [])
        .filter((action) => !filters.module || action.module === filters.module)
        .map((action) => ({ value: action.type, label: action.label })),
    ],
    [facets, filters.module],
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

        <div className="ml-auto flex flex-wrap items-center gap-2">
          {chips.length > 0 && (
            <Button type="button" variant="ghost" onClick={() => onChange(EMPTY_FILTERS)}>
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
