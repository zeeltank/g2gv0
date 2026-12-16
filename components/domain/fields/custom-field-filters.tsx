'use client'

/**
 * The custom-field filters of a list screen: one box per field the person may narrow the list by, in a row under the screen's own filters.
 *
 * It is a controlled row: the screen owns `values` (field id to what is asked for, empty meaning "not filtering by this one") and sends them with its own request.
 * What each kind of field offers: a pick-one, a pick-several and a yes / no a list of the choices (the list shows people who chose that one); a date a day to pick;
 * a number a box that waits until it holds a number; everything else a box to type in (the list shows people whose answer CONTAINS what was typed). A box that is typed
 * in waits for a short pause before it asks the screen to read its list again, so one request goes out for a word and not one for every letter.
 *
 * It draws nothing when there is nothing to filter by, so a screen can always render it.
 */

import { useEffect, useId, useRef, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import type { ResolvedField } from '@/lib/fields/types'

/** How long a typed box waits for the next letter before it asks. */
export const TYPING_PAUSE_MS = 400

/** What a number box may hold for the server to accept it (`ListFilter::number`). */
const NUMBER = /^-?\d{1,20}(\.\d{1,10})?$/

const CHOICE_TYPES = new Set(['dropdown', 'checkbox', 'pickmany'])

export interface CustomFieldFiltersProps {
  fields: ReadonlyArray<ResolvedField>
  /** Field id to what is asked for. */
  values: Readonly<Record<string, string>>
  onChange: (fieldId: number, value: string) => void
  onClear: () => void
  /** Change it to start every typed box empty again (after the screen's own Reset). */
  resetKey?: number
}

export function CustomFieldFilters({ fields, values, onChange, onClear, resetKey = 0 }: CustomFieldFiltersProps) {
  if (fields.length === 0) return null

  const active = fields.filter((field) => (values[String(field.id)] ?? '') !== '').length

  return (
    <div role="group" aria-label="Custom field filters" className="mt-3 flex flex-wrap items-end gap-2 border-t border-border/40 pt-3">
      {fields.map((field) => (
        <FilterBox key={`${field.id}-${resetKey}`} field={field} value={values[String(field.id)] ?? ''} onChange={(next) => onChange(field.id, next)} />
      ))}
      {active > 0 && (
        <Button type="button" variant="outline" size="sm" onClick={onClear}>
          Clear {active === 1 ? 'this filter' : `these ${active} filters`}
        </Button>
      )}
    </div>
  )
}

function FilterBox({ field, value, onChange }: { field: ResolvedField; value: string; onChange: (value: string) => void }) {
  const id = useId()

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-xs font-medium text-muted-foreground">
        {field.label}
      </label>
      <Control id={id} field={field} value={value} onChange={onChange} />
    </div>
  )
}

function Control({ id, field, value, onChange }: { id: string; field: ResolvedField; value: string; onChange: (value: string) => void }) {
  if (field.type === 'yesno') {
    return <Select id={id} aria-label={field.label} value={value} onChange={onChange} className="w-40" options={[{ label: 'All', value: '' }, { label: 'Yes', value: 'yes' }, { label: 'No', value: 'no' }]} />
  }

  if (CHOICE_TYPES.has(field.type)) {
    return <Select id={id} aria-label={field.label} value={value} onChange={onChange} className="w-40" options={[{ label: 'All', value: '' }, ...field.options.map((option) => ({ label: option.label, value: option.value }))]} />
  }

  if (field.type === 'date') {
    return (
      <input
        id={id}
        type="date"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="w-40 rounded-md border border-border bg-card px-3 py-2 text-sm"
      />
    )
  }

  return <TypedBox id={id} value={value} numeric={field.type === 'number'} onCommit={onChange} />
}

/** A box that holds what is being typed and tells the screen once the typing has paused. */
function TypedBox({ id, value, numeric, onCommit }: { id: string; value: string; numeric: boolean; onCommit: (value: string) => void }) {
  const [text, setText] = useState(value)
  const commit = useRef(onCommit)

  useEffect(() => {
    commit.current = onCommit
  })

  const trimmed = text.trim()
  const unusable = numeric && trimmed !== '' && !NUMBER.test(trimmed)

  useEffect(() => {
    // Nothing to say while the box already matches the screen, or while what is typed could not be a number yet (a lone minus sign, a stray letter).
    if (trimmed === value || unusable) return

    const timer = setTimeout(() => commit.current(trimmed), TYPING_PAUSE_MS)

    return () => clearTimeout(timer)
  }, [trimmed, value, unusable])

  return (
    <div className="flex flex-col gap-1">
      <Input
        id={id}
        value={text}
        onChange={(event) => setText(event.target.value)}
        inputMode={numeric ? 'decimal' : undefined}
        autoComplete="off"
        maxLength={191}
        aria-invalid={unusable || undefined}
        className="w-40"
      />
      {unusable && <span className="text-xs text-destructive">Enter a number</span>}
    </div>
  )
}
