'use client'

/**
 * ONE custom field, drawn by its type, with the house controls.
 *
 * Every screen that shows a custom field uses this component: the Add and Edit forms, the section a host drops in, and the live preview inside the editor. That is
 * what makes the preview honest: it is not a picture of the input, it is the input.
 *
 * ── WHAT EACH TYPE BECOMES ──────────────────────────────────────────────────
 *
 *   Short text     one-line box (a ready-made format such as PIN code or PAN sets the keyboard and the length)
 *   Long text      several lines
 *   Number         a number box with the decimal keyboard and the allowed range
 *   Date           the house date picker; the answer is `2026-04-01`
 *   Yes / No       two radio buttons, so "not answered" is different from "No"; a Clear button takes an answer back
 *   Pick one       a native list (it takes the field's error wiring, and it behaves inside a drawer)
 *   Pick several   a group of tick boxes; the answer is `|a|b|`, so two ticks are two answers
 *   Phone number   `tel`, with the phone keyboard
 *   Email address  `email`, with the email keyboard
 *
 * An old `checkbox` field holds ONE of its choices, so it is drawn as Pick one. An old `file` field is shown, never filled: there is no upload path to put the
 * file on, and guessing one would lose what the person chose.
 *
 * ── WHAT EVERY ONE OF THEM HAS ──────────────────────────────────────────────
 *
 * A visible label tied to the control, a required marker that a screen reader hears, the help text linked with `aria-describedby`, the error text linked the same
 * way with the control marked `aria-invalid`, and a target of at least 24 px. The read-only variant (`readOnly`, or a field this person may not change) shows the
 * label and the answer as text, and an answer hidden from this person as "Hidden".
 *
 * The component holds no state of its own: the value comes in and the new one goes out through `onChange`, as text in the form the server stores.
 */

import { useId, type ReactNode } from 'react'
import { EyeOff } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { DatePicker } from '@/components/ui/date-picker'
import { Input } from '@/components/ui/input'
import { Radio, RadioGroup } from '@/components/ui/radio-group'
import { Textarea } from '@/components/ui/textarea'
import { Field, NativeSelect, type FieldControlProps } from '@/components/shared/scaffolds/form-field'
import { toDateOnly } from '@/lib/date-only'
import { formatAnswer, HIDDEN_WORD, NOT_SET_WORD } from '@/lib/fields/display'
import type { AnswerField } from '@/lib/fields/types'
import { activeChoices, joinPickMany, MAX_LONG_TEXT, MAX_SHORT_TEXT, splitPickMany } from '@/lib/fields/validate'

export interface DynamicFieldProps {
  field: AnswerField
  /** The answer, as the server stores it: text, `yes` / `no`, `|a|b|`, `2026-04-01`. */
  value: string | null | undefined
  onChange?: (value: string | null) => void
  /** What is wrong with the answer, in a sentence. */
  error?: string | null
  disabled?: boolean
  /** Show the label and the answer as text. */
  readOnly?: boolean
  /** Overrides the browser's autofill hint. Phone and email fields say `tel` and `email`; a screen that edits somebody else's record may say `off`. */
  autoComplete?: string
}

const FILLABLE = new Set(['text', 'textarea', 'number', 'date', 'yesno', 'dropdown', 'checkbox', 'pickmany', 'phone', 'email'])

export function DynamicField(props: DynamicFieldProps) {
  const { field } = props
  const display = props.readOnly || field.masked || field.editable === false || !FILLABLE.has(field.type)

  return display ? <ReadOnlyField {...props} /> : <EditableField {...props} />
}

// ───────────────────────────────────────────────────────────────────────────── the display variant

function ReadOnlyField({ field, value }: DynamicFieldProps) {
  const labelId = useId()
  const text = field.masked ? null : formatAnswer({ type: field.type, options: field.options }, value)
  const unsupported = field.type === 'file' && text === null && !field.masked

  return (
    <div role="group" aria-labelledby={labelId} className="flex min-w-0 flex-col gap-1">
      <p id={labelId} className="text-sm font-medium text-foreground">
        {field.label}
      </p>
      {field.masked ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <EyeOff className="size-4 shrink-0" aria-hidden="true" />
          {HIDDEN_WORD}
        </p>
      ) : text !== null ? (
        <p className="whitespace-pre-line break-words text-sm text-foreground">{text}</p>
      ) : (
        <p className="text-sm text-muted-foreground">{unsupported ? 'Files cannot be added here yet.' : NOT_SET_WORD}</p>
      )}
      {field.help_text && <p className="text-xs text-muted-foreground">{field.help_text}</p>}
    </div>
  )
}

// ───────────────────────────────────────────────────────────────────────────── the editable variant

function EditableField(props: DynamicFieldProps) {
  const { field } = props

  if (field.type === 'yesno' || field.type === 'pickmany') return <GroupField {...props} />

  return (
    <Field label={field.label} required={field.required} hint={field.help_text || undefined} error={props.error || undefined} wide={field.type === 'textarea'}>
      {(control) => <Control {...props} control={control} />}
    </Field>
  )
}

function Control({ field, value, onChange, disabled, autoComplete, control }: DynamicFieldProps & { control: FieldControlProps }) {
  const text = value ?? ''
  const set = (next: string) => onChange?.(next === '' ? null : next)

  switch (field.type) {
    case 'textarea':
      return <Textarea {...control} rows={3} maxLength={MAX_LONG_TEXT} disabled={disabled} autoComplete={autoComplete ?? 'off'} value={text} onChange={(event) => set(event.target.value)} />

    case 'number':
      return (
        <Input
          {...control}
          type="number"
          inputMode="decimal"
          step="any"
          min={field.number_min ?? undefined}
          max={field.number_max ?? undefined}
          disabled={disabled}
          autoComplete={autoComplete ?? 'off'}
          value={text}
          onChange={(event) => set(event.target.value)}
          // A number box that changes when the page is scrolled over it quietly corrupts answers.
          onWheel={(event) => event.currentTarget.blur()}
        />
      )

    // A phone number or an e-mail address here is about the person the record is for (an emergency contact, a referee), never the person typing it: the browser's own autofill would offer the
    // operator's number or address for somebody else's. A screen that really asks for the operator's own passes `autoComplete`.
    case 'phone':
      return <Input {...control} type="tel" inputMode="tel" disabled={disabled} autoComplete={autoComplete ?? 'off'} value={text} onChange={(event) => set(event.target.value)} />

    case 'email':
      return <Input {...control} type="email" inputMode="email" spellCheck={false} disabled={disabled} autoComplete={autoComplete ?? 'off'} value={text} onChange={(event) => set(event.target.value)} />

    case 'date':
      // The house date picker takes an id and nothing else, so what a control would carry itself (that it is required, how it is described) goes on a group
      // around it that carries the field's name. There is no `aria-invalid` here: ARIA has no invalid state for a group or a button, so the error is in the
      // description and in the red text under the picker.
      return (
        <div role="group" aria-label={field.required ? `${field.label}, required` : field.label} aria-describedby={control['aria-describedby']}>
          <DatePicker id={control.id} value={value || undefined} placeholder="Pick a day" disabled={disabled} onChange={(day) => onChange?.(day ? toDateOnly(day) : null)} />
        </div>
      )

    case 'dropdown':
    case 'checkbox': {
      const offered = activeChoices(field.options)
      const gone = text !== '' && !offered.some((option) => option.value === text)

      return (
        <NativeSelect {...control} disabled={disabled} value={text} onChange={(event) => set(event.target.value)}>
          <option value="">Choose one</option>
          {offered.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
          {gone && <option value={text}>{`${formatAnswer({ type: field.type, options: field.options }, text)} (no longer offered)`}</option>}
        </NativeSelect>
      )
    }

    default: {
      const preset = field.preset
      const format =
        preset === 'pincode'
          ? { inputMode: 'numeric' as const, maxLength: 6 }
          : preset === 'pan'
            ? { maxLength: 10, autoCapitalize: 'characters', spellCheck: false }
            : { maxLength: MAX_SHORT_TEXT }

      return <Input {...control} {...format} type="text" disabled={disabled} autoComplete={autoComplete ?? 'off'} value={text} onChange={(event) => set(event.target.value)} />
    }
  }
}

// ───────────────────────────────────────────────────────────────────────────── the two groups

/** Yes / No and Pick several are several controls under one name, so the name is a labelled group and not a `label for`. */
function GroupField({ field, value, onChange, error, disabled }: DynamicFieldProps) {
  const base = useId()
  const labelId = `${base}-label`
  const helpId = `${base}-help`
  const errorId = `${base}-error`
  const describedBy = [field.help_text ? helpId : null, error ? errorId : null].filter(Boolean).join(' ') || undefined
  const invalid = error ? true : undefined
  const many = field.type === 'pickmany'

  return (
    // `gap-1.5` is the house Field's own rhythm for label, control and message: a group sits on it so the form does not read as uneven.
    <div className={many ? 'flex min-w-0 flex-col gap-1.5 sm:col-span-2' : 'flex min-w-0 flex-col gap-1.5'}>
      <span id={labelId} className="text-sm font-medium text-foreground">
        {field.label}
        {field.required && (
          <>
            <span aria-hidden="true" className="ml-1 text-primary">
              *
            </span>
            {many && <span className="sr-only"> (required)</span>}
          </>
        )}
      </span>

      {many ? (
        <PickSeveral field={field} value={value} onChange={onChange} disabled={disabled} labelId={labelId} describedBy={describedBy} invalid={invalid} />
      ) : (
        <YesNo value={value} onChange={onChange} disabled={disabled} labelId={labelId} describedBy={describedBy} invalid={invalid} required={field.required} clearable={!field.required} />
      )}

      {field.help_text && (
        <p id={helpId} className="text-xs text-muted-foreground">
          {field.help_text}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}

interface GroupParts {
  labelId: string
  describedBy: string | undefined
  invalid: true | undefined
  disabled?: boolean
}

function YesNo({
  value,
  onChange,
  disabled,
  labelId,
  describedBy,
  invalid,
  required,
  clearable,
}: GroupParts & { value: string | null | undefined; onChange?: (value: string | null) => void; required: boolean; clearable: boolean }): ReactNode {
  const name = useId()
  const answer = value === 'yes' || value === 'no' ? value : ''

  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
      <RadioGroup
        value={answer}
        onValueChange={(next) => onChange?.(next)}
        disabled={disabled}
        aria-labelledby={labelId}
        aria-describedby={describedBy}
        aria-invalid={invalid}
        aria-required={required ? true : undefined}
        className="flex-row flex-wrap gap-x-6 gap-y-2"
      >
        <Radio size="lg" name={name} value="yes" label="Yes" />
        <Radio size="lg" name={name} value="no" label="No" />
      </RadioGroup>
      {clearable && answer !== '' && !disabled && (
        <Button type="button" variant="ghost" size="xs" onClick={() => onChange?.(null)}>
          Clear
        </Button>
      )}
    </div>
  )
}

function PickSeveral({
  field,
  value,
  onChange,
  disabled,
  labelId,
  describedBy,
  invalid,
}: GroupParts & { field: AnswerField; value: string | null | undefined; onChange?: (value: string | null) => void }): ReactNode {
  const offered = activeChoices(field.options)
  const picked = new Set(splitPickMany(value))

  const toggle = (choice: string, on: boolean) => {
    const next = new Set(picked)
    if (on) next.add(choice)
    else next.delete(choice)
    // Written in the order the choices were made, so the same ticks always make the same answer.
    onChange?.(joinPickMany(offered.map((option) => option.value).filter((candidate) => next.has(candidate))))
  }

  return (
    <div role="group" aria-labelledby={labelId} aria-describedby={describedBy} className="flex flex-col gap-1">
      {offered.map((option) => (
        <label key={option.value} className="flex min-h-8 cursor-pointer items-center gap-2 text-sm text-foreground">
          <Checkbox size="lg" checked={picked.has(option.value)} disabled={disabled} aria-invalid={invalid} onCheckedChange={(on) => toggle(option.value, on)} />
          {option.label}
        </label>
      ))}
    </div>
  )
}
