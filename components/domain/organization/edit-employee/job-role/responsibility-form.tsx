'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Field, NativeSelect } from '@/components/shared/scaffolds/form-field'
import type { EmployeeResponsibility, EmployeeResponsibilityInput } from '@/services/organization/employee-record'
import { fieldMessagesOf, sentenceOf } from '../profile/shared'
import { LEVEL_NUMBERS } from './role-model'

type Problems = Partial<Record<'level' | 'title' | 'details' | 'form', string>>

/**
 * One responsibility, added or changed in place: its level (1 to 7), what it is, and the details if there are any. It does not close itself: `onSave` resolves when the server
 * accepted it (the list then closes the form) and rejects with the server's own sentence, which is shown beside the field it is about.
 */
export function ResponsibilityForm({ item, levels, onSave, onCancel }: {
  /** The responsibility being changed, or null for a new one. */
  item: EmployeeResponsibility | null
  levels: ReadonlyArray<{ number: number; name: string }>
  onSave: (input: EmployeeResponsibilityInput) => Promise<void>
  onCancel: () => void
}) {
  const [level, setLevel] = useState(item ? String(item.level) : '')
  const [title, setTitle] = useState(item?.title ?? '')
  const [details, setDetails] = useState(item?.details ?? '')
  const [problems, setProblems] = useState<Problems>({})
  const [saving, setSaving] = useState(false)
  const first = useRef<HTMLSelectElement | null>(null)

  useEffect(() => { first.current?.focus() }, [])

  const numbers = levels.length > 0 ? levels : LEVEL_NUMBERS.map((number) => ({ number, name: '' }))

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const found: Problems = {}
    const chosen = Number(level)
    if (level === '' || !Number.isInteger(chosen) || chosen < 1 || chosen > 7) found.level = 'Choose a level from 1 to 7.'
    if (title.trim() === '') found.title = 'Enter what the person is responsible for.'
    setProblems(found)
    if (Object.keys(found).length > 0) return

    setSaving(true)
    try {
      await onSave({ level: chosen, title: title.trim(), details: details.trim() === '' ? null : details.trim() })
    } catch (cause) {
      const fields = fieldMessagesOf(cause)
      setProblems({
        level: fields.level,
        title: fields.title,
        details: fields.details,
        form: Object.keys(fields).length === 0 ? sentenceOf(cause, 'This responsibility could not be saved.') : undefined,
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={(event) => { void submit(event) }} noValidate aria-label={item ? 'Change responsibility' : 'Add responsibility'} className="flex flex-wrap gap-4 rounded-lg border border-border bg-muted/30 p-4">
      <div className="min-w-[14rem] flex-1">
        <Field label="Level" required error={problems.level}>
          {(control) => (
            <NativeSelect {...control} ref={first} value={level} onChange={(event) => { setLevel(event.target.value); setProblems((previous) => ({ ...previous, level: undefined })) }}>
              <option value="">Choose a level</option>
              {numbers.map((entry) => <option key={entry.number} value={String(entry.number)}>{entry.name ? `Level ${entry.number} · ${entry.name}` : `Level ${entry.number}`}</option>)}
            </NativeSelect>
          )}
        </Field>
      </div>

      <div className="min-w-[14rem] flex-[2]">
        <Field label="What they are responsible for" required error={problems.title}>
          {(control) => (
            <Input {...control} value={title} maxLength={150} autoComplete="off" className="transition-colors" onChange={(event) => { setTitle(event.target.value); setProblems((previous) => ({ ...previous, title: undefined })) }} />
          )}
        </Field>
      </div>

      <div className="basis-full">
        <Field label="Details" hint="Optional. Up to 500 characters." error={problems.details}>
          {(control) => (
            <Textarea {...control} value={details} maxLength={500} rows={3} className="transition-colors" onChange={(event) => { setDetails(event.target.value); setProblems((previous) => ({ ...previous, details: undefined })) }} />
          )}
        </Field>
      </div>

      <div className="flex basis-full flex-wrap items-center gap-3">
        <Button type="submit" size="sm" disabled={saving}>{saving ? 'Saving…' : item ? 'Save changes' : 'Add'}</Button>
        <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={onCancel}>Cancel</Button>
        {problems.form && <p role="alert" className="text-sm text-destructive">{problems.form}</p>}
      </div>
    </form>
  )
}
