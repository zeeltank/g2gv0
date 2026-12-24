'use client'

import { useCallback, useId, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { useConfirm } from '@/components/shared/scaffolds/use-confirm'
import { useReturnFocus } from '@/hooks/use-return-focus'
import { getLaravelContext } from '@/lib/laravel-context'
import { cn } from '@/lib/utils'
import type { Employee } from '@/types/employee'
import {
  employeeRecordService,
  type EmployeeResponsibility,
  type EmployeeResponsibilityInput,
  type ResponsibilityLevel,
  type ResponsibilityOverview,
} from '@/services/organization/employee-record'
import { Loading, PlainState } from '../profile/parts'
import { NOT_ON_THIS_SERVER, dataOf, readProblem, sentenceOf, statusOf } from '../profile/shared'
import { useLoaded } from '../profile/use-loaded'
import { Fold, InfoTip, LevelMeter } from './cards'
import { LevelMeaning } from './level-meaning'
import { ResponsibilityForm } from './responsibility-form'
import { choiceOfLevel, levelCards, levelOfChoice, limitSentence, type LevelCard } from './role-model'

export const RESPONSIBILITY_REFUSED = "You do not have access to this person's level of responsibility."

/** The sentence for a change the server refused: its own words, except that a missing route is "not available on this server yet" and a missing person or item is said as it is. */
export function writeProblem(cause: unknown, fallback: string): string {
  if (statusOf(cause) === 403) return 'You are not allowed to change this.'
  if (statusOf(cause) === 404) return cause instanceof Error && /was not found/i.test(cause.message) ? cause.message : NOT_ON_THIS_SERVER
  return sentenceOf(cause, fallback)
}

/**
 * Where this person's work sits on the seven-level scale, and the responsibilities written down for them: the current level as a card with a seven-step meter, the seven levels
 * in a closed card (choosable for HR), and the responsibilities in another. It reads and writes by itself: choosing a level and each responsibility is its own request, so it
 * has no Save button for the whole part. `canEdit` (HR) and the server's own `can_edit` must both agree before a control is drawn.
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

  if (state.status === 'loading') return <Loading>Loading the level of responsibility…</Loading>

  if (state.status === 'failed') {
    return (
      <PlainState tone="error" action={<Button type="button" variant="outline" size="sm" onClick={reload}>Try again</Button>}>
        {statusOf(state.cause) === 403 ? RESPONSIBILITY_REFUSED : readProblem(state.cause, 'The level of responsibility could not be loaded.')}
      </PlainState>
    )
  }

  const overview = state.value
  const editable = canEdit && overview.can_edit

  return (
    <div className="space-y-4" aria-busy={refreshing}>
      <CurrentLevel level={overview.level} />
      <LevelsPanel overview={overview} employeeId={id} editable={editable} onChanged={changed} />
      <Responsibilities overview={overview} employeeId={id} editable={editable} onChanged={changed} />
    </div>
  )
}

/** The current level, first on the tab: its name large, its number out of seven, a seven-step meter, and (closed) what the level means. */
function CurrentLevel({ level }: { level: ResponsibilityLevel | null }) {
  return (
    <section aria-label="Current level" className="space-y-4 rounded-xl border border-border bg-card p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p className="text-xs text-muted-foreground">Current level of responsibility</p>
          {level ? (
            <>
              <p className="text-sm tabular-nums text-muted-foreground">Level {level.number} of 7</p>
              <p className="break-words text-2xl font-medium text-foreground">{level.name || `Level ${level.number}`}</p>
              {level.essence && <p className="text-sm text-muted-foreground">{level.essence}</p>}
            </>
          ) : (
            <p className="text-sm text-muted-foreground">No level of responsibility is set yet.</p>
          )}
        </div>
        <InfoTip label="About the level of responsibility" className="-mr-1.5 -mt-1.5">
          <p>Where this person’s work sits on the seven-level scale.</p>
        </InfoTip>
      </div>

      <LevelMeter level={level?.number ?? null} />

      {level && <LevelMeaning number={level.number} />}
    </section>
  )
}

/** The class of one level row: quiet, with the chosen or current one marked by the primary border and a light tint. */
const rowClass = 'flex items-center gap-3 rounded-lg border border-border bg-background px-3 py-2.5 text-sm transition-colors'

/** The inside of one level row: its number, its name, and "Current" on the level the server holds. */
function LevelRow({ card, current }: { card: LevelCard; current: boolean }) {
  return (
    <>
      <span className="w-5 shrink-0 text-right tabular-nums text-muted-foreground"><span className="sr-only">Level </span>{card.number}</span>
      {' '}
      <span className="min-w-0 flex-1 break-words font-medium text-foreground">{card.name || `Level ${card.number}`}</span>
      {current && <>{' '}<span className="shrink-0 text-xs text-muted-foreground">Current</span></>}
    </>
  )
}

/**
 * The seven levels in one closed card. For HR the levels are choosable (one is chosen, then saved); for anyone else they are a plain list with the current one marked. The card's
 * open state lives here, above the picker, which is given a new `key` when the server's level changes.
 */
function LevelsPanel({ overview, employeeId, editable, onChanged }: {
  overview: ResponsibilityOverview
  employeeId: number
  editable: boolean
  onChanged: (message: string) => void
}) {
  const [open, setOpen] = useState(false)
  const current = overview.level?.number ?? null
  const cards = useMemo(() => levelCards(overview.levels), [overview.levels])

  return (
    <Fold title={editable ? 'Change level' : 'All seven levels'} summary={current === null ? 'Not set' : `Now level ${current}`} open={open} onOpenChange={setOpen}>
      {editable ? (
        <LevelPicker key={choiceOfLevel(current)} cards={cards} current={current} employeeId={employeeId} onChanged={onChanged} />
      ) : (
        <ol className="grid gap-2 sm:grid-cols-2">
          {cards.map((card) => (
            <li key={card.number} aria-current={card.number === current ? 'true' : undefined} className={cn(rowClass, card.number === current && 'border-primary bg-primary/5')}>
              <LevelRow card={card} current={card.number === current} />
            </li>
          ))}
        </ol>
      )}
    </Fold>
  )
}

/**
 * HR sets or clears the level. The choice starts from the level the server holds; the panel gives this component a new `key` when that level changes, so the choice always
 * follows the server (after a save, or when somebody else changed it).
 */
function LevelPicker({ cards, current, employeeId, onChanged }: {
  cards: LevelCard[]
  current: number | null
  employeeId: number
  onChanged: (message: string) => void
}) {
  const context = useMemo(() => getLaravelContext(), [])
  const group = useId()
  const saved = choiceOfLevel(current)
  const [choice, setChoice] = useState(saved)
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState('')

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

  const pick = (value: string) => {
    setChoice(value)
    setProblem('')
  }

  return (
    <form onSubmit={(event) => { event.preventDefault(); void save() }} className="space-y-4">
      <fieldset disabled={saving} className="min-w-0 space-y-2">
        <legend className="sr-only">Choose a level</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {cards.map((card) => (
            <label key={card.number} className="relative block cursor-pointer has-[:disabled]:cursor-default">
              <input
                type="radio"
                name={group}
                value={String(card.number)}
                checked={choice === String(card.number)}
                onChange={() => pick(String(card.number))}
                className="peer sr-only"
              />
              <span className={cn(rowClass, 'hover:bg-muted/50 peer-checked:border-primary peer-checked:bg-primary/5 peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-disabled:opacity-60')}>
                <LevelRow card={card} current={String(card.number) === saved} />
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="sm" disabled={saving || choice === saved}>{saving ? 'Saving…' : 'Save level'}</Button>
        {choice !== '' && <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={() => pick('')}>Clear level</Button>}
        {choice === '' && saved !== '' && <p className="text-sm text-muted-foreground">The level will be cleared.</p>}
      </div>
      {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
    </form>
  )
}

/** The responsibilities written down for the person, in one closed card: for HR a small form to add, change or remove one. */
function Responsibilities({ overview, employeeId, editable, onChanged }: {
  overview: ResponsibilityOverview
  employeeId: number
  editable: boolean
  onChanged: (message: string) => void
}) {
  const context = useMemo(() => getLaravelContext(), [])
  const [expanded, setExpanded] = useState(false)
  const [form, setForm] = useState<{ item: EmployeeResponsibility | null } | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const { confirm, confirmDialog } = useConfirm()
  const opener = useReturnFocus()
  const addButton = useRef<HTMLButtonElement | null>(null)

  const { items, max } = overview
  const full = items.length >= max

  const openForm = (item: EmployeeResponsibility | null, button: HTMLElement) => {
    opener.remember(button)
    setProblem('')
    setForm({ item })
    setExpanded(true)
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

  const toggle = (next: boolean) => {
    setExpanded(next)
    // A form that is hidden with its card is dropped: it would otherwise stay open, out of sight, with "Add responsibility" disabled for it.
    if (!next) setForm(null)
  }

  return (
    <>
      <Fold
        title="Responsibilities"
        summary={full ? `${items.length} of ${max}` : String(items.length)}
        action={editable && !full ? (
          <Button ref={addButton} type="button" size="sm" disabled={form !== null || busy} onClick={(event) => openForm(null, event.currentTarget)}>Add responsibility</Button>
        ) : undefined}
        open={expanded}
        onOpenChange={toggle}
      >
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground">{full ? `${items.length} of ${max} added. ${limitSentence(max)}` : limitSentence(max)}</p>

          {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}

          {form && !form.item && <ResponsibilityForm levels={overview.levels} item={null} onSave={saveAndExplain} onCancel={close} />}

          {items.length === 0 ? (
            <PlainState>{editable ? 'No responsibilities have been added yet.' : 'No responsibilities have been added.'}</PlainState>
          ) : (
            <ul className="space-y-2">
              {items.map((item) => (
                <li key={item.id} className={cn(form?.item?.id !== item.id && 'rounded-lg border border-border bg-background p-3')}>
                  {form?.item?.id === item.id ? (
                    <ResponsibilityForm levels={overview.levels} item={item} onSave={saveAndExplain} onCancel={close} />
                  ) : (
                    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="text-xs tabular-nums text-muted-foreground">Level {item.level}{item.level_name ? ` · ${item.level_name}` : ''}</p>
                        <p className="break-words text-sm font-medium text-foreground">{item.title}</p>
                        {item.details && <p className="whitespace-pre-line break-words text-sm text-muted-foreground">{item.details}</p>}
                      </div>
                      {editable && (
                        <div className="flex shrink-0 gap-1">
                          <Button type="button" variant="ghost" size="sm" disabled={form !== null || busy} aria-label={`Edit ${item.title}`} onClick={(event) => openForm(item, event.currentTarget)}>Edit</Button>
                          <Button type="button" variant="ghost" size="sm" disabled={form !== null || busy} aria-label={`Remove ${item.title}`} onClick={(event) => { void remove(item, event.currentTarget) }}>Remove</Button>
                        </div>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </Fold>
      {confirmDialog}
    </>
  )
}
