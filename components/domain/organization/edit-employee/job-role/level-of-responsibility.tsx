'use client'

import { useCallback, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Field, NativeSelect } from '@/components/shared/scaffolds/form-field'
import { useConfirm } from '@/components/shared/scaffolds/use-confirm'
import { useReturnFocus } from '@/hooks/use-return-focus'
import { getLaravelContext } from '@/lib/laravel-context'
import type { Employee } from '@/types/employee'
import {
  employeeRecordService,
  type EmployeeResponsibility,
  type EmployeeResponsibilityInput,
  type ResponsibilityLevel,
  type ResponsibilityOverview,
} from '@/services/organization/employee-record'
import { Loading, PlainState, SectionHead } from '../profile/parts'
import { NOT_ON_THIS_SERVER, dataOf, readProblem, sentenceOf, statusOf } from '../profile/shared'
import { useLoaded } from '../profile/use-loaded'
import { LevelMeaning } from './level-meaning'
import { ResponsibilityForm } from './responsibility-form'
import { choiceOfLevel, levelOfChoice, levelOptions, limitSentence } from './role-model'

export const RESPONSIBILITY_REFUSED = "You do not have access to this person's level of responsibility."

/** The sentence for a change the server refused: its own words, except that a missing route is "not available on this server yet" and a missing person or item is said as it is. */
export function writeProblem(cause: unknown, fallback: string): string {
  if (statusOf(cause) === 403) return 'You are not allowed to change this.'
  if (statusOf(cause) === 404) return cause instanceof Error && /was not found/i.test(cause.message) ? cause.message : NOT_ON_THIS_SERVER
  return sentenceOf(cause, fallback)
}

/**
 * Where this person's work sits on the seven-level scale, and the responsibilities written down for them. It reads and writes by itself: choosing a level and each responsibility
 * is its own request, so it has no Save button for the whole part. `canEdit` (HR) and the server's own `can_edit` must both agree before a control is drawn.
 */
export function LevelOfResponsibility({ employee, canEdit, onNotice, onProfileChanged }: {
  employee: Employee
  canEdit: boolean
  onNotice: (message: string) => void
  onProfileChanged: () => Promise<void>
}) {
  const context = useMemo(() => getLaravelContext(), [])
  const id = Number(employee.id)
  const { state, reload, refreshing } = useLoaded<ResponsibilityOverview>(`responsibility-${id}`, async () => dataOf(await employeeRecordService.responsibility.get(context, id)))

  /** The History tab and the list row are read again by the shell; a failure of that read is not a failure of the change. */
  const changed = useCallback((message: string) => {
    onNotice(message)
    reload()
    void Promise.resolve(onProfileChanged()).catch(() => undefined)
  }, [onNotice, reload, onProfileChanged])

  const head = <SectionHead title="Level of responsibility" purpose="Where this person’s work sits on the seven-level scale." />

  if (state.status === 'loading') return <div className="space-y-5">{head}<Loading>Loading the level of responsibility…</Loading></div>

  if (state.status === 'failed') {
    return (
      <div className="space-y-5">
        {head}
        <PlainState tone="error" action={<Button type="button" variant="outline" size="sm" onClick={reload}>Try again</Button>}>
          {statusOf(state.cause) === 403 ? RESPONSIBILITY_REFUSED : readProblem(state.cause, 'The level of responsibility could not be loaded.')}
        </PlainState>
      </div>
    )
  }

  const overview = state.value
  const editable = canEdit && overview.can_edit

  return (
    <div className="space-y-6" aria-busy={refreshing}>
      {head}
      <CurrentLevel level={overview.level} />
      {editable && <LevelPicker key={choiceOfLevel(overview.level?.number)} overview={overview} employeeId={id} onChanged={changed} />}
      {overview.level && <LevelMeaning number={overview.level.number} />}
      <Responsibilities overview={overview} employeeId={id} editable={editable} onChanged={changed} />
    </div>
  )
}

/** The current level as a plain row: its number in the figure column, then its name and what it is in a line. */
function CurrentLevel({ level }: { level: ResponsibilityLevel | null }) {
  if (!level) return <PlainState>No level of responsibility is set yet.</PlainState>
  return (
    <div className="flex items-baseline gap-4 border-y border-border py-3">
      <span className="w-8 shrink-0 text-right text-xl font-medium tabular-nums text-foreground"><span className="sr-only">Level </span>{level.number}</span>
      <div className="min-w-0 space-y-1">
        <p className="text-sm font-medium text-foreground">{level.name}</p>
        {level.essence && <p className="text-sm text-muted-foreground">{level.essence}</p>}
      </div>
    </div>
  )
}

/**
 * HR sets or clears the level. The choice starts from the level the server holds; the part gives this component a new `key` when that level changes, so the choice always
 * follows the server (after a save, or when somebody else changed it).
 */
function LevelPicker({ overview, employeeId, onChanged }: {
  overview: ResponsibilityOverview
  employeeId: number
  onChanged: (message: string) => void
}) {
  const context = useMemo(() => getLaravelContext(), [])
  const saved = choiceOfLevel(overview.level?.number)
  const [choice, setChoice] = useState(saved)
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState('')
  const options = useMemo(() => levelOptions(overview.levels), [overview.levels])

  const save = async () => {
    setSaving(true)
    setProblem('')
    try {
      await employeeRecordService.responsibility.setLevel(context, employeeId, levelOfChoice(choice))
      onChanged(choice === '' ? 'Level cleared' : 'Level saved')
    } catch (cause) {
      setProblem(writeProblem(cause, 'The level could not be saved.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={(event) => { event.preventDefault(); void save() }} className="flex flex-wrap items-end gap-3">
      <div className="min-w-[14rem] max-w-sm flex-1">
        <Field label="Level">
          {(control) => (
            <NativeSelect {...control} value={choice} disabled={saving} onChange={(event) => { setChoice(event.target.value); setProblem('') }}>
              {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </NativeSelect>
          )}
        </Field>
      </div>
      <Button type="submit" size="sm" disabled={saving || choice === saved}>{saving ? 'Saving…' : 'Save level'}</Button>
      {problem && <p role="alert" className="basis-full text-sm text-destructive">{problem}</p>}
    </form>
  )
}

/** The responsibilities written down for the person: a list, and for HR a small form to add, change or remove one. */
function Responsibilities({ overview, employeeId, editable, onChanged }: {
  overview: ResponsibilityOverview
  employeeId: number
  editable: boolean
  onChanged: (message: string) => void
}) {
  const context = useMemo(() => getLaravelContext(), [])
  const [form, setForm] = useState<{ item: EmployeeResponsibility | null } | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const { confirm, confirmDialog } = useConfirm()
  const opener = useReturnFocus()
  const addButton = useRef<HTMLButtonElement | null>(null)

  const { items, max } = overview
  const full = items.length >= max

  const open = (item: EmployeeResponsibility | null, button: HTMLElement) => {
    opener.remember(button)
    setProblem('')
    setForm({ item })
  }

  const close = () => {
    setForm(null)
    // The button that opened the form is still on the page, only disabled while it was open: give focus back once it can take it.
    setTimeout(() => opener.onCloseAutoFocus(new Event('close', { cancelable: true })), 0)
  }

  const save = async (input: EmployeeResponsibilityInput) => {
    const editing = form?.item ?? null
    if (editing) await employeeRecordService.responsibilities.update(context, employeeId, editing.id, input)
    else await employeeRecordService.responsibilities.add(context, employeeId, input)
    close()
    onChanged(editing ? 'Responsibility saved' : 'Responsibility added')
  }

  const saveAndExplain = async (input: EmployeeResponsibilityInput) => {
    try {
      await save(input)
    } catch (cause) {
      // The form shows the server's per-field sentences; one that has no field is turned into the plain sentence for a missing route or a refusal.
      if (statusOf(cause) === 404 || statusOf(cause) === 403) throw new Error(writeProblem(cause, 'This responsibility could not be saved.'))
      throw cause
    }
  }

  const remove = async (item: EmployeeResponsibility, button: HTMLElement) => {
    opener.remember(button)
    const yes = await confirm({
      title: `Remove “${item.title}”?`,
      description: 'It will no longer be listed as a responsibility of this person.',
      confirmLabel: 'Remove',
    })
    if (!yes) {
      opener.onCloseAutoFocus(new Event('close', { cancelable: true }))
      return
    }
    setBusy(true)
    setProblem('')
    try {
      await employeeRecordService.responsibilities.remove(context, employeeId, item.id)
      onChanged('Responsibility removed')
      addButton.current?.focus()
    } catch (cause) {
      setProblem(writeProblem(cause, 'This responsibility could not be removed.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-labelledby="responsibilities-title" className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h4 id="responsibilities-title" className="text-sm font-medium text-foreground">Responsibilities</h4>
        <p className="text-sm text-muted-foreground">
          {full ? `${items.length} of ${max} added. ${limitSentence(max)}` : limitSentence(max)}
        </p>
        {editable && !full && (
          <Button ref={addButton} type="button" size="sm" disabled={form !== null || busy} onClick={(event) => open(null, event.currentTarget)}>Add responsibility</Button>
        )}
      </div>

      {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}

      {form && !form.item && <ResponsibilityForm levels={overview.levels} item={null} onSave={saveAndExplain} onCancel={close} />}

      {items.length === 0 ? (
        <PlainState>{editable ? 'No responsibilities have been added yet.' : 'No responsibilities have been added.'}</PlainState>
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {items.map((item) => (
            <li key={item.id} className="py-3">
              {form?.item?.id === item.id ? (
                <ResponsibilityForm levels={overview.levels} item={item} onSave={saveAndExplain} onCancel={close} />
              ) : (
                <div className="flex flex-wrap gap-x-4 gap-y-2">
                  <span className="w-8 shrink-0 text-right text-sm tabular-nums text-muted-foreground"><span className="sr-only">Level </span>{item.level}</span>
                  <div className="min-w-[14rem] flex-1 space-y-1">
                    <p className="break-words text-sm font-medium text-foreground">{item.title}</p>
                    {item.level_name && <p className="text-xs text-muted-foreground">{item.level_name}</p>}
                    {item.details && <p className="whitespace-pre-line break-words text-sm text-muted-foreground">{item.details}</p>}
                  </div>
                  {editable && (
                    <div className="flex shrink-0 gap-1">
                      <Button type="button" variant="ghost" size="sm" disabled={form !== null || busy} aria-label={`Edit ${item.title}`} onClick={(event) => open(item, event.currentTarget)}>Edit</Button>
                      <Button type="button" variant="ghost" size="sm" disabled={form !== null || busy} aria-label={`Remove ${item.title}`} onClick={(event) => { void remove(item, event.currentTarget) }}>Remove</Button>
                    </div>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {confirmDialog}
    </section>
  )
}
