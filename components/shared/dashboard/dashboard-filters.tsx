'use client'

import * as React from 'react'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'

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

export interface DashboardFiltersProps {
  fields: FilterField[]
  onReset: () => void
  /** The Clear button is drawn only while something is filtered, so a quiet page stays quiet. */
  canReset: boolean
  ariaLabel?: string
}

/** The filter row every dashboard shares: a label above each dropdown, and a Clear button that appears only when it has something to clear. */
export function DashboardFilters({ fields, onReset, canReset, ariaLabel = 'Filters' }: DashboardFiltersProps) {
  return (
    <div role="group" aria-label={ariaLabel} className="flex flex-wrap items-end gap-x-4 gap-y-3">
      {fields.map((field) => (
        <div key={field.key} title={field.title} className="flex w-full min-w-0 flex-col gap-1 sm:w-48">
          <span className="text-xs text-muted-foreground">{field.label}</span>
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
      {canReset && (
        <Button variant="ghost" size="sm" onClick={onReset} className="h-9">
          Clear filters
        </Button>
      )}
    </div>
  )
}
