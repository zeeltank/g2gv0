'use client'

/**
 * Selectors for the facts a mobility record names: a grade, a job title.
 *
 * Both used to be typed text (or, after the 19 Dec change, a CLOSED list built
 * from the grades that happen to sit on existing internal jobs - which meant a
 * tenant with no graded job could never set one). They are now chosen from what
 * the organisation already holds, and each has a way past the list that fits what
 * it names:
 *
 *   Grade        a selector of the tenant's grades PLUS "Add a new grade", because
 *                grades are not a master here and the first one has to come from
 *                somewhere.
 *   Job title    a selector of the tenant's job roles. Free text is offered only
 *                when the tenant has configured NO job roles, so the list is
 *                never bypassed by habit.
 */

import * as React from 'react'

import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'

export interface FieldOption {
  value: string
  label: string
}

const ADD_NEW = '__add_new__'
const NOTHING = '__nothing__'

/**
 * The options the select shows: the list, plus the record's current value when it
 * is not on the list (so editing never blanks it), plus - when asked - the
 * "add a new one" entry. Pure, so it is testable.
 */
export function choiceOptions(
  options: FieldOption[],
  current: string,
  { addLabel, emptyLabel }: { addLabel?: string; emptyLabel: string },
): FieldOption[] {
  const typed = current.trim()
  const known = options.some((option) => option.label.toLowerCase() === typed.toLowerCase())
  return [
    { value: NOTHING, label: emptyLabel },
    ...options.map((option) => ({ value: option.label, label: option.label })),
    ...(typed && !known ? [{ value: typed, label: `${typed} (not on the list)` }] : []),
    ...(addLabel ? [{ value: ADD_NEW, label: addLabel }] : []),
  ]
}

/** The select's value for the record's current text: the matching option, the text itself, or "nothing". */
export function selectedValue(options: FieldOption[], current: string): string {
  const typed = current.trim()
  if (!typed) return NOTHING
  return options.find((option) => option.label.toLowerCase() === typed.toLowerCase())?.label ?? typed
}

/**
 * One field: a select over `options`, falling back to typing when there is
 * nothing to select from (always, when `alwaysOfferAdd`, through its own entry).
 */
export function ChoiceField({
  label,
  value,
  onChange,
  options,
  emptyLabel,
  addLabel,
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
  /** When given, the select ends with this entry and picking it opens a text box. */
  addLabel?: string
  typePlaceholder: string
  /** Shown under the text box when it is there because the list is empty. */
  noneConfiguredNote: string
  required?: boolean
  className?: string
}) {
  const id = React.useId()
  const [adding, setAdding] = React.useState(false)
  const listed = options.length > 0

  return (
    <div className={className ?? 'flex flex-col gap-1.5'}>
      <Label htmlFor={id}>
        {label}
        {required ? <span className="text-destructive"> *</span> : null}
      </Label>

      {!listed || adding ? (
        <>
          <Input
            id={id}
            value={value}
            required={required}
            onChange={(event) => onChange(event.target.value)}
            placeholder={typePlaceholder}
            autoFocus={adding}
          />
          {listed ? (
            <button
              type="button"
              className="self-start text-[11px] font-medium text-primary hover:underline"
              onClick={() => {
                setAdding(false)
                onChange('')
              }}
            >
              Choose from the list instead
            </button>
          ) : (
            <p className="text-[11px] text-muted-foreground">{noneConfiguredNote}</p>
          )}
        </>
      ) : (
        <Select
          id={id}
          value={selectedValue(options, value)}
          options={choiceOptions(options, value, { addLabel, emptyLabel })}
          onChange={(next) => {
            if (next === ADD_NEW) {
              setAdding(true)
              onChange('')
              return
            }
            onChange(next === NOTHING ? '' : next)
          }}
        />
      )}
    </div>
  )
}
