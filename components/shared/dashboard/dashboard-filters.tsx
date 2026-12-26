'use client'

import * as React from 'react'
import { SlidersHorizontal } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select } from '@/components/ui/select'
import { ListSearch } from '@/components/shared/scaffolds/list-search'

export const ALL_VALUE = 'all'

export interface FilterField {
  key: string
  label: string
  value: string
  options: { label: string; value: string }[]
  onChange: (value: string) => void
  disabled?: boolean
  /** Said on hover, e.g. why a filter is switched off. */
  title?: string
  /** What the first option is called ("All", or "None set up" when there is nothing to choose). */
  allLabel?: string
}

/** The search box at the start of the row. It sends what was typed once typing pauses (`ListSearch`), not on every keystroke. */
export interface FilterSearch {
  /** The search the list currently shows. */
  value: string
  onSearch: (q: string) => void
  placeholder?: string
  /** What a screen reader calls the box ("Search candidates"). */
  label?: string
  /** Milliseconds of quiet before `onSearch` is called (`ListSearch` default: 300). */
  delay?: number
}

interface MoreFieldBase {
  key: string
  label: string
  disabled?: boolean
  /** Said on hover, e.g. why a filter is switched off. */
  title?: string
}

/**
 * A field of the "More filters" popover: what does not fit the row (dates, numbers, a switch, the rarely used dropdowns). They are NATIVE controls on purpose: the app's own Select portals,
 * and a popover reads a click on its list as "outside" and closes (`components/domain/gantt/gantt-filters-popover.tsx` found this first).
 */
export type MoreFilterField =
  | (MoreFieldBase & { type: 'select'; value: string; options: { label: string; value: string }[]; onChange: (value: string) => void; allLabel?: string })
  | (MoreFieldBase & { type: 'date'; value: string; onChange: (value: string) => void; min?: string; max?: string })
  | (MoreFieldBase & { type: 'number'; value: string; onChange: (value: string) => void; min?: number; max?: number; step?: number; placeholder?: string })
  | (MoreFieldBase & { type: 'toggle'; value: boolean; onChange: (value: boolean) => void; description?: string })

/** Whether a "More filters" field is narrowing the list right now. */
export function moreFilterActive(field: MoreFilterField): boolean {
  switch (field.type) {
    case 'select':
      return field.value !== '' && field.value !== ALL_VALUE
    case 'toggle':
      return field.value === true
    default:
      return field.value.trim() !== ''
  }
}

/** The number on the "More filters" button: how many of its fields are on. */
export function moreFilterCount(fields: readonly MoreFilterField[]): number {
  return fields.filter(moreFilterActive).length
}

export interface DashboardFiltersProps {
  fields: FilterField[]
  onReset: () => void
  /** The Clear button is drawn only while something is filtered, so a quiet page stays quiet. Count the search text and the "More filters" fields too. */
  canReset: boolean
  ariaLabel?: string
  /** A search box before the dropdowns. */
  search?: FilterSearch
  /** The rarely used fields, behind one "More filters (n)" button after the dropdowns. */
  more?: MoreFilterField[]
  /** What sits at the right end of the row: the view switch (`SegmentedControl`), Export, the main action. */
  trailing?: React.ReactNode
}

const LABEL = 'text-xs text-muted-foreground'
const NATIVE_SELECT = 'h-9 w-full rounded-lg border border-input bg-background px-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50'

/** One field of the popover. */
function MoreFilterInput({ id, field }: { id: string; field: MoreFilterField }) {
  if (field.type === 'toggle') {
    return (
      <div title={field.title} className="space-y-0.5">
        <label htmlFor={id} className="flex min-h-6 cursor-pointer items-center gap-2 text-sm text-foreground">
          <input
            id={id}
            type="checkbox"
            checked={field.value}
            disabled={field.disabled}
            onChange={(event) => field.onChange(event.target.checked)}
            className="size-4 shrink-0 cursor-pointer accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          {field.label}
        </label>
        {field.description && <p className="pl-6 text-xs text-muted-foreground">{field.description}</p>}
      </div>
    )
  }
  return (
    <div title={field.title} className="flex flex-col gap-1">
      <label htmlFor={id} className={LABEL}>{field.label}</label>
      {field.type === 'select' && (
        <select id={id} value={field.value || ALL_VALUE} disabled={field.disabled} onChange={(event) => field.onChange(event.target.value)} className={NATIVE_SELECT}>
          <option value={ALL_VALUE}>{field.allLabel ?? 'All'}</option>
          {field.options.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
      )}
      {field.type === 'date' && (
        <Input id={id} type="date" autoComplete="off" value={field.value} min={field.min} max={field.max} disabled={field.disabled} onChange={(event) => field.onChange(event.target.value)} className="h-9" />
      )}
      {field.type === 'number' && (
        <Input
          id={id}
          type="number"
          inputMode="decimal"
          autoComplete="off"
          value={field.value}
          min={field.min}
          max={field.max}
          step={field.step}
          placeholder={field.placeholder}
          disabled={field.disabled}
          onChange={(event) => field.onChange(event.target.value)}
          className="h-9"
        />
      )}
    </div>
  )
}

/** The one "More filters (n)" button and the popover it opens. The count is a number with a word beside it, never a colour that has to be guessed. */
function MoreFilters({ fields }: { fields: readonly MoreFilterField[] }) {
  const base = React.useId()
  const count = moreFilterCount(fields)
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="h-9 gap-1.5" aria-label={count > 0 ? `More filters, ${count} applied` : 'More filters'}>
          <SlidersHorizontal className="size-4" strokeWidth={1.5} aria-hidden="true" />
          More filters
          {count > 0 && (
            <span className="inline-grid h-5 min-w-5 place-items-center rounded-full bg-foreground px-1.5 text-xs font-medium tabular-nums text-background">{count}</span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" aria-label="More filters" className="max-h-[min(72vh,36rem)] w-[min(20rem,calc(100vw-2rem))] space-y-3 overflow-y-auto overscroll-contain">
        {fields.map((field) => (
          <MoreFilterInput key={field.key} id={`${base}-${field.key}`} field={field} />
        ))}
      </PopoverContent>
    </Popover>
  )
}

/**
 * The filter row every list and dashboard shares: an optional search box, a label above each dropdown, one "More filters (n)" button for what does not fit, a Clear button that appears only
 * when it has something to clear, and a slot at the right end for the view switch and the main action. A drawer is never used for filters.
 */
export function DashboardFilters({ fields, onReset, canReset, ariaLabel = 'Filters', search, more, trailing }: DashboardFiltersProps) {
  return (
    <div role="group" aria-label={ariaLabel} className="flex flex-wrap items-end gap-x-4 gap-y-3">
      {search && (
        <div className="w-full min-w-0 sm:w-64">
          <ListSearch value={search.value} onSearch={search.onSearch} placeholder={search.placeholder ?? 'Search…'} label={search.label ?? 'Search'} delay={search.delay} className="h-9" />
        </div>
      )}
      {fields.map((field) => (
        <div key={field.key} title={field.title} className="flex w-full min-w-0 flex-col gap-1 sm:w-48">
          <span className={LABEL}>{field.label}</span>
          <Select
            value={field.value || ALL_VALUE}
            options={[{ label: field.allLabel ?? 'All', value: ALL_VALUE }, ...field.options]}
            onChange={field.onChange}
            disabled={field.disabled}
            className="h-9 rounded-lg text-sm"
            aria-label={field.label}
          />
        </div>
      ))}
      {more && more.length > 0 && <MoreFilters fields={more} />}
      {canReset && (
        <Button variant="ghost" size="sm" onClick={onReset} className="h-9">
          Clear filters
        </Button>
      )}
      {trailing && <div className="ml-auto flex flex-wrap items-center gap-2">{trailing}</div>}
    </div>
  )
}
