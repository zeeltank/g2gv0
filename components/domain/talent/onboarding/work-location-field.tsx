'use client'

/**
 * Where someone works, chosen rather than typed.
 *
 * A work centre the organisation has configured is CHOSEN from its list: two
 * spellings of one place split every location report. Only a tenant with no
 * centres at all gets a text box, and the box says why. A place a legacy record
 * already holds that is not (or no longer) a configured centre stays visible as
 * its own option, so editing a record never silently blanks it.
 *
 * The stored value is the centre's NAME, because the Talent records keep a text
 * location; the choice is made from the list all the same.
 */

import * as React from 'react'

import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import type { OrgReferenceState } from './org-reference'

/** The select's own "no centre chosen" value. */
const NOT_SET = '__not_set__'

export function WorkLocationField({
  value,
  onChange,
  reference,
  disabled,
  label = 'Work location',
  notSetLabel = 'Not set',
  className,
}: {
  value: string
  onChange: (value: string) => void
  reference: OrgReferenceState
  disabled?: boolean
  label?: string
  /** What the empty choice reads as, e.g. "Use the employee's own centre". */
  notSetLabel?: string
  className?: string
}) {
  const id = React.useId()
  const centres = reference.locations
  const typed = value.trim()
  const configured = centres.find((centre) => centre.label.toLowerCase() === typed.toLowerCase())

  const options = [
    { value: NOT_SET, label: notSetLabel },
    ...centres.map((centre) => ({ value: centre.label, label: centre.label })),
    ...(typed && !configured ? [{ value: typed, label: `${typed} (not a configured centre)` }] : []),
  ]

  return (
    <div className={className ?? 'flex flex-col gap-1.5'}>
      <Label htmlFor={id} className="text-xs font-semibold text-muted-foreground">
        {label}
      </Label>
      {reference.loading || !reference.loaded ? (
        <Input id={id} value="" placeholder="Loading work centres…" disabled readOnly />
      ) : centres.length > 0 ? (
        <Select
          id={id}
          value={typed ? (configured ? configured.label : typed) : NOT_SET}
          options={options}
          onChange={(next) => onChange(next === NOT_SET ? '' : next)}
          disabled={disabled}
        />
      ) : (
        <>
          <Input
            id={id}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            placeholder="Type the work location"
            disabled={disabled}
          />
          <p className="text-[11px] text-muted-foreground">
            No work centres are configured for this organisation, so the location is typed.
          </p>
        </>
      )}
    </div>
  )
}
