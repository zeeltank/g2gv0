'use client'

/**
 * "Who": the person or people a step reaches, as a choice of friendly words, and under it how many people that really is.
 *
 * The choices are the scope's words (`registry.scopes[].targets`) in names a person uses: Me, The person it is about, Their manager, Their department head, My team,
 * Everyone in the department, A specific person, Everyone with a role. A personal workflow is never offered "My team"; a run that is about nobody in particular (a schedule for a
 * department) is never offered "their manager". The word picked decides whether a second control follows: a person, or a role.
 *
 * "Reaches 12 people" is the server's count from "Try it", for THIS step. When the server cannot say how many ("Nobody reports to the owner of this workflow.") it says why, and
 * that sentence is shown as the server wrote it.
 */
import { useEffect, useMemo, useState } from 'react'
import { filterPeople, nameOf, personLabel } from '@/lib/automation/builder/lookups'
import { ids, keys } from '@/lib/automation/builder/errors'
import { peopleCount, roleLabel } from '@/lib/automation/builder/labels'
import { scopeWords, triggerHasSubject, triggerOf } from '@/lib/automation/builder/offers'
import {
  changeTargetWord, composeTarget, parseTarget, personIdOf, restrictWords, roleKeyOf, SUBJECT_WORDS, targetChoicesWith, type TargetWord,
} from '@/lib/automation/builder/targets'
import type { RegistryParam } from '@/lib/platform/automations'
import { cn } from '@/lib/utils'
import { ChoicePicker } from './choice-picker'
import { Field, SelectBox } from './fields'
import { useForm } from './form-context'

/** How many people the server says the step at this place reaches, or why it cannot say. */
export function ReachNote({ stepKey, word }: { stepKey: string; word: TargetWord | null }) {
  const { preview, draft, registry, sampleUserId } = useForm()
  const row = preview.data?.steps.find((s) => s.key === stepKey)
  if (!row) return null

  const trigger = triggerOf(registry, draft.trigger.event)
  const aboutAPerson = draft.trigger.kind === 'event' && trigger?.has_subject === true
  // An event workflow asks about a person the server does not know until one is picked under "Try it": its sentence about "nobody in particular" would be wrong here.
  const needsSample = aboutAPerson && sampleUserId === null && word !== null && SUBJECT_WORDS.has(word) && row.reaches === null

  let text: string | null = null
  if (needsSample) text = 'Choose a person under “Try it” to see who this reaches.'
  else if (row.reaches !== null) text = `Reaches ${peopleCount(row.reaches)}`
  else if (row.note) text = row.note
  if (text === null) return null

  return <p aria-live="polite" className={cn('break-words text-sm', row.reaches !== null ? 'font-medium text-foreground' : 'text-muted-foreground', preview.stale && 'opacity-60')}>{text}</p>
}

export function PersonPicker({ id, value, onChange, label = 'Which person?', required = true }: { id: string; value: string; onChange: (value: string) => void; label?: string; required?: boolean }) {
  const { lookups, readOnly } = useForm()
  const [query, setQuery] = useState('')
  const chosen = personIdOf(value)
  const { items, total } = useMemo(() => filterPeople(lookups.data.people, query, 50), [lookups.data.people, query])
  const name = nameOf(lookups.data.people, chosen)
  const waiting = lookups.status === 'idle' || lookups.status === 'loading'
  const valueLabel = chosen === null ? undefined : (name ?? (waiting ? 'Loading…' : lookups.status === 'failed' ? 'A person (the list could not be loaded)' : 'Someone who is no longer in the organisation'))

  return (
    <Field id={id} label={label} required={required}>
      {(control) => (
        <ChoicePicker
          control={control}
          value={chosen === null ? null : String(chosen)}
          valueLabel={valueLabel}
          disabled={readOnly}
          placeholder="Choose a person…"
          searchLabel="Search people"
          items={items.map((p) => ({ id: String(p.id), label: personLabel(p) }))}
          total={total}
          loading={waiting}
          failure={lookups.status === 'failed' ? 'The list of people could not be loaded.' : null}
          onRetry={lookups.retry}
          onQuery={setQuery}
          emptyText="Nobody matches that."
          onChoose={(picked) => onChange(composeTarget('user', picked))}
        />
      )}
    </Field>
  )
}

export function TargetField({ index, stepKey, def, value, onChange }: {
  index: number
  stepKey: string
  def: RegistryParam
  value: string
  onChange: (value: string) => void
}) {
  const { draft, registry, problemOf, lookups, readOnly } = useForm()
  const parsed = parseTarget(value)
  const trigger = draft.trigger.kind === 'event' ? triggerOf(registry, draft.trigger.event) : null
  const choices = targetChoicesWith(
    {
      allowed: restrictWords(scopeWords(registry, draft.scopeType), def.options),
      hasSubject: triggerHasSubject(draft.trigger.kind, trigger, draft.scopeType),
      canPickPerson: lookups.status !== 'failed',
      canPickRole: registry.roles.length > 0,
    },
    value,
  )
  const chosen = choices.find((c) => c.word === parsed.word)
  const id = ids.stepParam(index, def.key)
  const { ensure } = lookups

  // A person can only be picked from the people list, which is asked for the first time a step wants one.
  useEffect(() => {
    if (parsed.word === 'user') ensure()
  }, [parsed.word, ensure])

  return (
    <div className="space-y-2">
      <Field id={id} label={def.label} required={def.required} hint={def.help || undefined} problem={problemOf(keys.stepParam(index, def.key))}>
        {(control) => (
          <SelectBox {...control} name={def.key} value={parsed.word ?? (value === '' ? '' : value)} disabled={readOnly} onChange={(e) => onChange(e.target.value === '' ? '' : changeTargetWord(value, e.target.value as TargetWord))}>
            <option value="">Choose who…</option>
            {value !== '' && parsed.word === null && <option value={value}>{value} (not available here)</option>}
            {choices.map((c) => <option key={c.word} value={c.word}>{c.label}</option>)}
          </SelectBox>
        )}
      </Field>
      {chosen && <p className="break-words text-xs text-muted-foreground">{chosen.help}</p>}
      {parsed.word === 'user' && <PersonPicker id={`${id}-person`} value={value} onChange={onChange} />}
      {parsed.word === 'role' && (
        <Field id={`${id}-role`} label="Which role?" required>
          {(control) => (
            <SelectBox {...control} name={`${def.key}-role`} value={roleKeyOf(value)} disabled={readOnly} onChange={(e) => onChange(composeTarget('role', e.target.value))}>
              <option value="">Choose a role…</option>
              {registry.roles.map((role) => <option key={role} value={role}>{roleLabel(role)}</option>)}
            </SelectBox>
          )}
        </Field>
      )}
      <ReachNote stepKey={stepKey} word={parsed.word} />
    </div>
  )
}
