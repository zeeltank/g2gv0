'use client'

import { useMemo } from 'react'

import { SearchableSelect } from '@/components/ui/searchable-select'
import { Field, NativeSelect } from '@/components/shared/scaffolds'
import { ASSIGNEE_CHOICES, ROLE_STEP_NOTE, assigneeWords, sentenceCase } from '@/lib/process/labels'
import type { EditorStep } from '@/lib/process/steps'
import type { AssigneeType, ScopeType } from '@/lib/process/types'
import { ROLES } from '@/types/role'
import { useSource, type PeopleSource, type PersonOption } from '../people'

export interface AssigneeChange {
  type: AssigneeType | null
  value: string | null
  label: string | null
}

const NO_PEOPLE: PersonOption[] = []

/**
 * "Who does this step": a kind (a named person, anyone with a role, the head of the department, whoever started the process, whoever did the step before, the manager
 * of the person it is about, or nobody yet) and, for the first two, the person or the role.
 *
 * Nobody yet is a choice on the list and the state a new step starts in, so it is never an empty field; the process cannot be published until it is changed. The head of the
 * department is offered only to a process that belongs to a department, because anywhere else there is no department to take it from. A Notify step tells one person (`told`),
 * and a role has no single person, so "Anyone with a role" is not offered to it.
 */
export function AssigneeEditor({
  step,
  scope,
  roles,
  people,
  label,
  told = false,
  onChange,
  disabled,
}: {
  step: Pick<EditorStep, 'assignee_type' | 'assignee_value' | 'assignee_label'>
  scope: ScopeType
  /** The roles a step may be given to, when the catalogue names them; otherwise the product's own list. */
  roles: ReadonlyArray<{ value: string; label: string }> | null
  people: PeopleSource
  label: string
  /** The field says who is told (a Notify step), not who does the step. */
  told?: boolean
  onChange: (next: AssigneeChange) => void
  disabled: boolean
}) {
  const kind = step.assignee_type ?? ''
  const roleOptions = useMemo(() => (roles && roles.length > 0 ? roles : ROLES.map((role) => ({ value: role.id, label: role.label }))), [roles])
  const offered = ASSIGNEE_CHOICES.filter((choice) => (choice.value !== 'department_head' || scope === 'department' || step.assignee_type === 'department_head') && !(told && choice.value === 'role'))
  // A way of naming a person that this editor does not offer (a field of the run's own data, or one a later version adds) is still shown, as it is, while a step holds it.
  const held = step.assignee_type !== null && !offered.some((choice) => choice.value === step.assignee_type)
  const choices = held ? [...offered, { value: step.assignee_type as AssigneeType, label: assigneeWords(step) === 'Nobody yet' ? 'Set another way, kept as it is' : assigneeWords(step) }] : offered

  const list = useSource(kind === 'specific_user' ? () => people.list() : null, NO_PEOPLE, 'The list of people could not be loaded.', 'people')
  const personOptions = useMemo(() => {
    const options = list.value.map((person) => ({ value: String(person.id), label: person.name, hint: person.hint }))
    const held = step.assignee_type === 'specific_user' ? step.assignee_value : null

    // A person who has left the list (or a list that has not loaded) still shows by the name the process holds for them, so the field never reads as empty while it is not.
    return held && !options.some((option) => option.value === held) ? [{ value: held, label: step.assignee_label ?? 'Someone who is no longer listed', hint: null }, ...options] : options
  }, [list.value, step.assignee_type, step.assignee_value, step.assignee_label])

  return (
    <div className="grid gap-3">
      <Field label={label} hint={kind === '' ? (told ? 'A step with nobody to tell blocks publishing' : 'A step with nobody to do it blocks publishing') : undefined}>
        {(control) => (
          <NativeSelect
            {...control}
            value={kind}
            disabled={disabled}
            onChange={(event) => {
              const next = (event.target.value || null) as AssigneeType | null
              onChange({ type: next, value: null, label: null })
            }}
          >
            {choices.map((choice) => (
              <option key={choice.value} value={choice.value}>
                {choice.label}
              </option>
            ))}
          </NativeSelect>
        )}
      </Field>

      {kind === 'specific_user' ? (
        <div className="grid gap-1.5">
          <SearchableSelect
            aria-label="Person"
            placeholder={list.loading ? 'Loading people…' : 'Choose a person'}
            searchPlaceholder="Search by name"
            emptyMessage="Nobody has that name"
            disabled={disabled || list.loading}
            options={personOptions}
            value={step.assignee_value ?? ''}
            onChange={(id) => onChange({ type: 'specific_user', value: id, label: personOptions.find((option) => option.value === id)?.label ?? null })}
          />
          {list.error ? (
            <p role="alert" className="text-xs text-foreground">
              {list.error}
            </p>
          ) : null}
        </div>
      ) : null}

      {kind === 'role' ? (
        <>
          <Field label="Role">
            {(control) => (
              <NativeSelect {...control} value={step.assignee_value ?? ''} disabled={disabled} onChange={(event) => onChange({ type: 'role', value: event.target.value || null, label: null })}>
                <option value="">Choose a role</option>
                {roleOptions.map((role) => (
                  <option key={role.value} value={role.value}>
                    {sentenceCase(role.label)}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>
          <p className="text-xs text-muted-foreground">{ROLE_STEP_NOTE}</p>
        </>
      ) : null}
    </div>
  )
}
