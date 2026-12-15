'use client'

/**
 * One detail of a step, drawn from the registry's typed description of it: a line of text, a longer text, a number, a switch, a choice, a person or group (`target`), a record
 * picked from a list (`id`), or an address inside the product (`path`).
 *
 * Text a workflow sends (a notice's title and message, a task's name and details) can carry details of the run: the person's name, today's date, what the event carries. They are
 * added with buttons under the box ("Insert: The person's name, Today's date"), so nobody has to know how a detail is written; the buttons offered are exactly the ones the server
 * will fill in for this workflow.
 *
 * An `id` detail is a record on another screen (a course). It is chosen from a list, never typed as a number: a number nobody can look up is a mistake waiting to be saved. For a
 * kind of record this screen has no list for, it says so and leaves the detail as it is.
 */
import { useRef } from 'react'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { ids, keys } from '@/lib/automation/builder/errors'
import { insertFact, type FactChip } from '@/lib/automation/builder/facts'
import { humanize, paramHint } from '@/lib/automation/builder/labels'
import type { RegistryParam } from '@/lib/platform/automations'
import { cn } from '@/lib/utils'
import { CoursePicker } from './course-picker'
import { CONTROL, Field, NATIVE_COLOURS, ProblemLine, SelectBox } from './fields'
import { useForm } from './form-context'
import { TargetField } from './target-field'

function FactButtons({ chips, label, onInsert, disabled }: { chips: readonly FactChip[]; label: string; onInsert: (key: string) => void; disabled?: boolean }) {
  if (chips.length === 0) return null

  return (
    <div role="group" aria-label={`Add a detail to ${label}`} className="space-y-1">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs text-muted-foreground">Insert:</span>
        {chips.map((chip) => (
          <button
            key={chip.key}
            type="button"
            title={`Add ${chip.label.toLowerCase()}`}
            disabled={disabled}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onInsert(chip.key)}
            className="inline-flex min-h-10 touch-manipulation items-center rounded-full border border-input bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-60 sm:min-h-7"
          >
            {chip.label}
          </button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">{'Details such as {{today}} are filled in with the real thing when the workflow runs.'}</p>
    </div>
  )
}

function TextParam({ index, def, value, onChange, chips }: { index: number; def: RegistryParam; value: string; onChange: (value: string) => void; chips: readonly FactChip[] }) {
  const { problemOf, readOnly } = useForm()
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null)
  const long = def.type === 'text'

  const insert = (key: string) => {
    const el = inputRef.current
    const result = insertFact(el?.value ?? value, key, el?.selectionStart, el?.selectionEnd)
    onChange(result.text)
    if (el) {
      requestAnimationFrame(() => {
        el.focus()
        el.setSelectionRange(result.caret, result.caret)
      })
    }
  }

  return (
    <div className="space-y-2">
      <Field id={ids.stepParam(index, def.key)} label={def.label} required={def.required} hint={def.help || undefined} problem={problemOf(keys.stepParam(index, def.key))}>
        {(control) => long ? (
          <Textarea {...control} ref={inputRef as React.Ref<HTMLTextAreaElement>} name={def.key} rows={3} maxLength={def.max ?? undefined} autoComplete="off" disabled={readOnly} value={value} onChange={(e) => onChange(e.target.value)} className={cn('text-base sm:text-sm', NATIVE_COLOURS)} />
        ) : (
          <Input {...control} ref={inputRef as React.Ref<HTMLInputElement>} name={def.key} type="text" maxLength={def.max ?? undefined} autoComplete="off" disabled={readOnly} value={value} onChange={(e) => onChange(e.target.value)} className={cn(CONTROL, NATIVE_COLOURS)} />
        )}
      </Field>
      <FactButtons chips={chips} label={def.label} onInsert={insert} disabled={readOnly} />
    </div>
  )
}

export function ParamField({ index, stepKey, def, value, onChange, chips }: {
  index: number
  stepKey: string
  def: RegistryParam
  value: string
  onChange: (value: string) => void
  chips: readonly FactChip[]
}) {
  const { problemOf, readOnly } = useForm()
  const id = ids.stepParam(index, def.key)
  const problem = problemOf(keys.stepParam(index, def.key))
  const hint = def.help || undefined

  switch (def.type) {
    case 'target':
      return <TargetField index={index} stepKey={stepKey} def={def} value={value} onChange={onChange} />

    case 'string':
    case 'text':
      return <TextParam index={index} def={def} value={value} onChange={onChange} chips={chips} />

    case 'number':
      return (
        <Field id={id} label={def.label} required={def.required} hint={paramHint(def)} problem={problem} className="sm:max-w-48">
          {(control) => (
            <Input {...control} name={def.key} type="number" inputMode="numeric" step={1} min={def.min ?? undefined} max={def.max ?? undefined} autoComplete="off" disabled={readOnly} value={value} onChange={(e) => onChange(e.target.value)} className={cn(CONTROL, NATIVE_COLOURS)} />
          )}
        </Field>
      )

    case 'bool':
      return (
        <Field id={id} hint={hint} problem={problem}>
          {(control) => (
            <label className="flex min-h-10 cursor-pointer items-center gap-3 text-sm font-medium text-foreground sm:min-h-8">
              <Switch {...control} name={def.key} disabled={readOnly} checked={value === 'true'} onChange={(e) => onChange(e.target.checked ? 'true' : 'false')} />
              {def.label}
            </label>
          )}
        </Field>
      )

    case 'enum':
      return (
        <Field id={id} label={def.label} required={def.required} hint={hint} problem={problem} className="sm:max-w-64">
          {(control) => (
            <SelectBox {...control} name={def.key} value={value} disabled={readOnly} onChange={(e) => onChange(e.target.value)}>
              {!def.required && def.default === null && <option value="">Not set</option>}
              {value === '' && (def.required || def.default !== null) && <option value="">Choose one…</option>}
              {def.options.map((o) => <option key={o} value={o}>{o.includes('_') ? humanize(o) : o}</option>)}
            </SelectBox>
          )}
        </Field>
      )

    case 'id':
      if (def.pick === 'lms.course') {
        return (
          <Field id={id} label={def.label} required={def.required} hint={hint} problem={problem}>
            {(control) => <CoursePicker control={control} value={value} onChange={onChange} disabled={readOnly} />}
          </Field>
        )
      }

      // A record this screen has no list for. A bare number box would only invite a number nobody can look up, so it says what to do instead and leaves the detail as it is.
      return (
        <div id={id} tabIndex={-1} className="space-y-1 outline-none">
          <p className="text-sm font-medium text-foreground">{def.label}</p>
          <p className="break-words text-sm text-muted-foreground">Pick the {def.label.toLowerCase()} on the screen it belongs to: this list is not available here yet.</p>
          <ProblemLine id={`${id}-problem`} problem={problem} />
        </div>
      )

    case 'path':
      return (
        <Field id={id} label={def.label} required={def.required} hint={hint ?? 'An address inside the product, for example /module/lms.'} problem={problem}>
          {(control) => (
            <Input {...control} name={def.key} type="text" inputMode="url" maxLength={def.max ?? undefined} autoComplete="off" spellCheck={false} placeholder="/module/lms…" disabled={readOnly} value={value} onChange={(e) => onChange(e.target.value)} className={cn(CONTROL, NATIVE_COLOURS)} />
          )}
        </Field>
      )

    default:
      return null
  }
}
