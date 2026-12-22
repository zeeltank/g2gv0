'use client'

/**
 * Master setup: the bar that saves.
 *
 * It says the one thing a person needs before they press Save, in the same sentence on every area: how many people the change reaches, from which day, and that approved leave is
 * not touched. "From" is asked here ("Next leave year", "Today", "Pick a date") because a rule that starts on the wrong day is the commonest mistake, and it is forward only.
 *
 * The bar sticks to the bottom of the screen and keeps `scroll-padding-bottom` on the page as tall as itself, so a control that takes focus is never hidden behind it. Save is
 * disabled while "What this does" is still being worked out, so the count and the sentence above can never be older than the rules the person is about to save.
 *
 * On a phone it is one line (the count and the day, then Save); the long sentence is asked in a confirm dialog and the day is chosen in the sheet the header opens.
 */

import { useId, useRef } from 'react'
import { Button } from '@/components/ui/button'
import { useScrollPaddingFor } from '@/hooks/use-master-setup'
import { formatDayFull } from '@/lib/master-setup/dates'
import { COPY } from './copy'
import { ChoiceSelect, FieldMessage, Segmented } from './rule-controls'

export interface When {
  mode: 'next' | 'today' | 'date'
  date: string
}

/** The day a choice stands for, or null while it cannot be told (no leave year start known, or no date typed). */
export function whenDay(when: When, today: string, nextDay: string | null): string | null {
  if (when.mode === 'today') return today
  if (when.mode === 'next') return nextDay
  return when.date === '' ? null : when.date
}

/** "From when" as a list and, for "Pick a date", a date box. */
export function WhenControl({ when, onWhen, today, nextDay, error, disabled = false }: {
  when: When
  onWhen: (when: When) => void
  today: string
  nextDay: string | null
  error?: string | undefined
  disabled?: boolean
}) {
  const options = [
    ...(nextDay ? [{ value: 'next', label: COPY.whenNext(formatDayFull(nextDay)) }] : []),
    { value: 'today', label: COPY.whenToday },
    { value: 'date', label: COPY.whenDate },
  ]

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <ChoiceSelect
        label={COPY.whenLabel}
        value={when.mode === 'next' && !nextDay ? 'today' : when.mode}
        options={options}
        disabled={disabled}
        invalid={Boolean(error)}
        fieldPath="effective_from"
        onValue={(value) => onWhen({ mode: value === 'next' ? 'next' : value === 'date' ? 'date' : 'today', date: when.date === '' ? today : when.date })}
      />
      {when.mode === 'date' && (
        <input
          type="date"
          aria-label={COPY.dateLabel}
          aria-invalid={error ? true : undefined}
          min={today}
          value={when.date}
          disabled={disabled}
          data-field="effective_from"
          onChange={(event) => onWhen({ mode: 'date', date: event.target.value })}
          className="h-10 rounded-lg border border-input bg-transparent px-3 text-sm text-foreground outline-none focus-visible:border-primary/50 focus-visible:ring-4 focus-visible:ring-primary/10 aria-invalid:border-destructive sm:h-8"
        />
      )}
      {error && <FieldMessage>{error}</FieldMessage>}
    </span>
  )
}

export interface BarChoice {
  /** "the Sales department" */
  who: string
  /** How many people the rule for everyone reaches. */
  everyone: number | null
  value: 'all' | 'only'
  onChange: (value: 'all' | 'only') => void
}

export function SaveBar({ people, note, when, onWhen, today, nextDay, whenError, choice, phone, checking, saving, dirty, blocked, onCancel, onSave }: {
  /** How many people the change reaches, or null while that is being read. */
  people: number | null
  /** What a change leaves alone. Left out, it is the line for leave. */
  note?: string
  when: When
  onWhen: (when: When) => void
  today: string
  nextDay: string | null
  whenError?: string | undefined
  choice: BarChoice | null
  phone: boolean
  /** "What this does" is still being worked out. */
  checking: boolean
  saving: boolean
  dirty: boolean
  /** Something the person must fix first, or no right to change. */
  blocked: boolean
  onCancel: () => void
  onSave: () => void
}) {
  const bar = useRef<HTMLDivElement>(null)
  useScrollPaddingFor(bar)

  const day = whenDay(when, today, nextDay)
  const canSave = dirty && !checking && !saving && !blocked && day !== null

  return (
    <div ref={bar} data-save-bar className="sticky bottom-0 z-10 -mx-4 border-t border-border bg-card px-4 py-3 sm:mx-0 sm:rounded-b-lg">
      {phone ? (
        <div className="flex items-center justify-between gap-3">
          <p className="min-w-0 truncate text-sm text-foreground">{people === null ? (day ? formatDayFull(day) : '') : COPY.phoneBar(people, day ? formatDayFull(day) : '')}</p>
          <Button type="button" className="h-10 shrink-0 px-5" disabled={!canSave} aria-busy={saving || undefined} onClick={onSave}>
            {COPY.save}
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-2 text-sm text-foreground">
            {choice && (
              <ChangeChoice choice={choice} />
            )}
            <span>{people === null ? COPY.whenLabel : `${COPY.barPeople(people)}, ${COPY.barFrom}`}</span>
            <WhenControl when={when} onWhen={onWhen} today={today} nextDay={nextDay} error={whenError} disabled={saving} />
            <span className="text-muted-foreground">{note ?? COPY.approvedUnchanged}</span>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            {(checking || saving) && <span role="status" className="text-sm text-muted-foreground">{saving ? COPY.saving : COPY.checking}</span>}
            <Button type="button" variant="outline" className="h-10 sm:h-8" disabled={!dirty || saving} onClick={onCancel}>
              {COPY.cancel}
            </Button>
            <Button type="button" className="h-10 sm:h-8" disabled={!canSave} aria-busy={saving || undefined} onClick={onSave}>
              {COPY.save}
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

/** "Change for all 124" or "Only for the Sales department": asked when a group that has no rule of its own was picked while a rule is in force. */
function ChangeChoice({ choice }: { choice: BarChoice }) {
  const name = useId()

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <span id={`${name}-label`} className="sr-only">{COPY.whoGetsChange}</span>
      <Segmented
        name={name}
        labelledBy={`${name}-label`}
        value={choice.value}
        onChange={choice.onChange}
        choices={[
          { value: 'only', label: COPY.onlyFor(choice.who) },
          { value: 'all', label: choice.everyone === null ? COPY.changeForEveryone : COPY.changeForAll(choice.everyone) },
        ]}
      />
    </span>
  )
}
