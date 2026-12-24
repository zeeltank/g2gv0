'use client'

/**
 * Master setup: the small controls a rule is made of. Reusable by any versioned area; none of them knows about leave.
 *
 *  - `RuleRow`: a label on the left, the control on the right, the server's sentence under it, and a ruled line between rows (the screen is a policy handbook, not a stack of cards).
 *  - `Segmented`: a short choice drawn as joined buttons. Real radio buttons underneath, so the arrow keys and a screen reader work; the chosen one has a tick as well as a
 *    border and a step of surface, so colour is never the only cue.
 *  - `DaysInput`: a number with its unit beside it. Days take at most two decimals; what is typed while it is not yet a number (empty, "2.") is kept in the box and not sent on.
 *  - `ChoiceSelect`: a native list (it needs nothing special inside a drawer or a phone).
 *
 * Every control carries `data-field` with the path the server uses for its sentences (`leave_types.12.amount`), so a refused save can put focus on the right one.
 */

import { useId, useState, type ReactNode } from 'react'
import { Check } from 'lucide-react'
import { NativeSelect } from '@/components/shared/scaffolds/form-field'
import { isDaysTyping, parseDays } from '@/lib/master-setup/payload'
import { FIELD_ERROR_TEXT } from '@/lib/org-accounts/tones'
import { cn } from '@/lib/utils'

/** The server's sentence about one field, under it. */
export function FieldMessage({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <p id={id} className={cn('text-sm', FIELD_ERROR_TEXT)}>
      {children}
    </p>
  )
}

export interface RuleIds {
  label: string
  error: string
  hint: string
  /** `aria-describedby` for the control: the hint and the error that are there. */
  describedBy: string | undefined
}

/** A row of rules: label, control, then what the server said about it. */
export function RuleRow({ label, error, hint, children }: { label: string; error?: string | readonly (string | undefined)[] | undefined; hint?: ReactNode; children: (ids: RuleIds) => ReactNode }) {
  const base = useId()
  const messages = ([] as Array<string | undefined>).concat(error ?? []).filter((message): message is string => Boolean(message))
  const ids: RuleIds = {
    label: `${base}-label`,
    error: `${base}-error`,
    hint: `${base}-hint`,
    describedBy: [hint ? `${base}-hint` : null, messages.length > 0 ? `${base}-error` : null].filter(Boolean).join(' ') || undefined,
  }

  return (
    <div className="grid gap-1.5 py-3 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-4">
      <div id={ids.label} className="text-sm font-medium text-foreground sm:pt-2">
        {label}
      </div>
      <div className="min-w-0 space-y-1.5">
        {children(ids)}
        {hint && (
          <p id={ids.hint} className="text-xs text-muted-foreground">
            {hint}
          </p>
        )}
        {messages.length > 0 && (
          <div id={ids.error} className="space-y-0.5">
            {messages.map((message) => (
              <FieldMessage key={message}>{message}</FieldMessage>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

export interface Choice<V extends string> {
  value: V
  label: string
}

const SEGMENT =
  'inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-md border px-3 text-sm font-medium transition-colors has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50 sm:min-h-8'
const SEGMENT_ON = 'border-foreground bg-muted text-foreground'
const SEGMENT_OFF = 'border-transparent bg-card text-muted-foreground hover:bg-muted hover:text-foreground'

export function Segmented<V extends string>({ name, labelledBy, describedBy, value, choices, onChange, disabled = false, fieldPath }: {
  name: string
  /** The id of the text that names the group (the row's label). */
  labelledBy: string
  describedBy?: string | undefined
  value: V | null
  choices: ReadonlyArray<Choice<V>>
  onChange: (value: V) => void
  disabled?: boolean
  fieldPath?: string
}) {
  // The first radio takes focus when the server's sentence is about this group.
  const focusable = choices.findIndex((choice) => choice.value === value)

  return (
    <fieldset aria-labelledby={labelledBy} aria-describedby={describedBy} disabled={disabled} className="min-w-0 border-0 p-0">
      <div className="inline-flex max-w-full flex-wrap gap-1 rounded-lg border border-border bg-card p-1">
        {choices.map((choice, index) => {
          const checked = choice.value === value

          return (
            <label key={choice.value} className={cn(SEGMENT, checked ? SEGMENT_ON : SEGMENT_OFF, disabled && 'cursor-not-allowed opacity-60')}>
              <input
                type="radio"
                className="sr-only"
                name={name}
                value={choice.value}
                checked={checked}
                disabled={disabled}
                data-field={index === (focusable >= 0 ? focusable : 0) ? fieldPath : undefined}
                onChange={() => onChange(choice.value)}
              />
              {checked && <Check className="size-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />}
              {choice.label}
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}

const INPUT =
  'h-10 w-20 rounded-lg border border-input bg-transparent px-3 text-right text-sm tabular-nums text-foreground outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-primary/50 focus-visible:ring-4 focus-visible:ring-primary/10 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive sm:h-8'

function showNumber(value: number | null): string {
  return value === null ? '' : String(value)
}

/**
 * A number with its unit. `value` is what the rule holds; what is typed is kept here until it is a number. A box that is left empty or half typed shows the rule's number
 * again when it loses focus, unless it may be empty (`allowEmpty`: "no limit").
 */
export function DaysInput({ label, value, onValue, unit, integer = false, allowEmpty = false, placeholder, disabled = false, invalid = false, describedBy, fieldPath }: {
  label: string
  value: number | null
  onValue: (value: number | null) => void
  unit?: string
  integer?: boolean
  allowEmpty?: boolean
  placeholder?: string
  disabled?: boolean
  invalid?: boolean
  describedBy?: string | undefined
  fieldPath?: string
}) {
  const [text, setText] = useState(() => showNumber(value))
  const [seen, setSeen] = useState(value)

  // The rule changed from outside (a different leave type, an example, "use this again"): show its number, unless the box already says it.
  if (seen !== value) {
    setSeen(value)
    if ((text.trim() === '' ? null : Number(text)) !== value) setText(showNumber(value))
  }

  const typing = (next: string) => (integer ? /^\d*$/.test(next) : isDaysTyping(next))

  const change = (next: string) => {
    if (!typing(next)) return

    setText(next)

    if (next.trim() === '') {
      if (allowEmpty) onValue(null)
      return
    }

    const parsed = integer ? (/^\d+$/.test(next) ? Number(next) : null) : parseDays(next)
    if (parsed !== null) onValue(parsed)
  }

  const blur = () => {
    // Empty is an answer where "no limit" is allowed; anywhere else the box goes back to the rule's own number.
    if (text.trim() === '' && allowEmpty) return
    setText(showNumber(value))
  }

  return (
    <span className="inline-flex items-center gap-2">
      <input
        type="text"
        inputMode={integer ? 'numeric' : 'decimal'}
        autoComplete="off"
        name={fieldPath}
        className={INPUT}
        aria-label={label}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        data-field={fieldPath}
        placeholder={placeholder}
        disabled={disabled}
        value={text}
        onChange={(event) => change(event.target.value)}
        onBlur={blur}
      />
      {unit && <span className="text-sm text-muted-foreground">{unit}</span>}
    </span>
  )
}

/** A native list. `options` come from the server. */
export function ChoiceSelect({ label, value, options, onValue, disabled = false, invalid = false, describedBy, fieldPath, className }: {
  label: string
  value: string
  options: ReadonlyArray<{ value: string; label: string }>
  onValue: (value: string) => void
  disabled?: boolean
  invalid?: boolean
  describedBy?: string | undefined
  fieldPath?: string
  className?: string
}) {
  return (
    <NativeSelect
      aria-label={label}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      data-field={fieldPath}
      disabled={disabled}
      value={value}
      onChange={(event) => onValue(event.target.value)}
      className={cn('h-10 w-auto min-w-0 max-w-full sm:h-8', className)}
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </NativeSelect>
  )
}
