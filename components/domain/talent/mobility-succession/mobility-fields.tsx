'use client'

/**
 * The selector for the job title a mobility record names (a job, the roles of a transfer, the designations of a promotion).
 *
 * It is chosen from the tenant's job roles. Free text is offered only when the tenant has configured NO job roles, so the list is never bypassed by habit.
 */

import * as React from 'react'

import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { withLegacyLocations, type CenterChoice, type SelectOption } from '@/lib/talent/center-options'

export interface FieldOption {
  value: string
  label: string
}

const NOTHING = '__nothing__'

/**
 * The options the select shows: the list, plus the record's current value when it
 * is not on the list (so editing never blanks it). Pure, so it is testable.
 *
 * The value an option stands for is its label: it is what a record keeps and what a
 * typed value is compared with.
 */
export function choiceOptions(
  options: FieldOption[],
  current: string,
  { emptyLabel }: { emptyLabel: string },
): FieldOption[] {
  const typed = current.trim()
  const known = options.some((option) => option.label.toLowerCase() === typed.toLowerCase())
  return [
    { value: NOTHING, label: emptyLabel },
    ...options.map((option) => ({ value: option.label, label: option.label })),
    ...(typed && !known ? [{ value: typed, label: `${typed} (not on the list)` }] : []),
  ]
}

/* ------------------------------------------------------------------ *
 * The filters of the internal jobs list (UI rework of 25 Dec 2026, track T2)
 * ------------------------------------------------------------------ */

/**
 * The Location filter's options: "All", then every center the organisation has configured (the value is the center's NAME, because a job stores the name its form's center picker gave it),
 * then each different location text already typed on a job that matches no center, marked "(not a configured center)" so an old job stays filterable. Pure, so it is testable.
 *
 * `centersKnown` is false while the centers are still being read (or where nothing can read them): the typed locations are then listed as they are, without the mark, because
 * "not a configured center" would be a guess about a list that has not arrived.
 */
export function locationFilterOptions(centers: readonly CenterChoice[], typedLocations: readonly (string | null | undefined)[], centersKnown = true): SelectOption[] {
  return [
    { value: 'All', label: 'Location: All' },
    ...withLegacyLocations(centers, typedLocations).map((option) => ({ value: option.value, label: `Location: ${centersKnown ? option.label : option.value}` })),
  ]
}

/* ------------------------------------------------------------------ *
 * `?action=create-job`, the hand-off from the Talent dashboard (contract of the UI rework)
 * ------------------------------------------------------------------ */

export const ACTION_PARAM = 'action'

/** The one action this screen understands. */
export const CREATE_JOB_ACTION = 'create-job'

/** The action a `?action=` value asks for, or null: an unknown key is ignored, never guessed at. */
export function mobilityActionFrom(value: string | null | undefined): typeof CREATE_JOB_ACTION | null {
  return (value ?? '').trim() === CREATE_JOB_ACTION ? CREATE_JOB_ACTION : null
}

/** The address to replace the current one with: same path and query, minus `action` (a one-shot instruction, not state: left in the address it would reopen the form on every visit). */
export function withoutActionParam(pathname: string, search: URLSearchParams | string): string {
  const query = new URLSearchParams(typeof search === 'string' ? search : search.toString())
  query.delete(ACTION_PARAM)
  const rest = query.toString()
  return rest ? `${pathname}?${rest}` : pathname
}

/** The select's value for the record's current text: the matching option, the text itself, or "nothing". */
export function selectedValue(options: FieldOption[], current: string): string {
  const typed = current.trim()
  if (!typed) return NOTHING
  return options.find((option) => option.label.toLowerCase() === typed.toLowerCase())?.label ?? typed
}

/** One field: a select over `options`, falling back to typing when there is nothing to select from. */
export function ChoiceField({
  label,
  value,
  onChange,
  options,
  emptyLabel,
  typePlaceholder,
  noneConfiguredNote,
  required,
  className,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  options: FieldOption[]
  /** The "nothing chosen" entry, e.g. "Not set". */
  emptyLabel: string
  typePlaceholder: string
  /** Shown under the text box when it is there because the list is empty. */
  noneConfiguredNote: string
  required?: boolean
  className?: string
}) {
  const id = React.useId()
  const listed = options.length > 0

  return (
    <div className={className ?? 'flex flex-col gap-1.5'}>
      <Label htmlFor={id}>
        {label}
        {required ? <span className="text-destructive"> *</span> : null}
      </Label>

      {!listed ? (
        <>
          <Input
            id={id}
            value={value}
            required={required}
            onChange={(event) => onChange(event.target.value)}
            placeholder={typePlaceholder}
          />
          <p className="text-[11px] text-muted-foreground">{noneConfiguredNote}</p>
        </>
      ) : (
        <Select
          id={id}
          value={selectedValue(options, value)}
          options={choiceOptions(options, value, { emptyLabel })}
          onChange={(next) => onChange(next === NOTHING ? '' : next)}
        />
      )}
    </div>
  )
}
