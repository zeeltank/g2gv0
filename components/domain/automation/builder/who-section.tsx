'use client'

/**
 * "Who is it for?": the scope of the workflow, and the department or role when the scope needs one.
 *
 * Only the scopes the registry lists AND the host screen allows are offered, and one sentence under the choice says what a workflow of that scope can reach. The scope is chosen
 * once: the server's update ignores it, so for a workflow that already exists (or one whose screen decided it) it is shown as words and not as a choice, and the form says so.
 *
 * The department and role lists come from the Employee Directory's reference data, loaded when a department or role is actually asked for. If they cannot be loaded the picker says so
 * and offers to try again; the rest of the form carries on.
 */
import { useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { SCOPE_LABEL, SCOPE_REACH } from '@/lib/automation/builder/labels'
import { changeScope, scopeNeedsRef } from '@/lib/automation/builder/draft'
import { nameOf, type Choice } from '@/lib/automation/builder/lookups'
import { keys, ids } from '@/lib/automation/builder/errors'
import { offeredScopes } from '@/lib/automation/builder/offers'
import type { AutomationScopeType } from '@/lib/platform/automations'
import { ChoicePicker } from './choice-picker'
import { Field, Section, SelectBox } from './fields'
import { useForm } from './form-context'

function RefPicker({ list, noun }: { list: Choice[]; noun: 'department' | 'role' }) {
  const { draft, update, problemOf, lookups, defaults, readOnly, scopeMade } = useForm()
  const fixed = defaults?.scope_type === draft.scopeType && typeof defaults.scope_ref === 'number' && defaults.scope_ref > 0
  const chosenName = nameOf(list, draft.scopeRef)
  const question = noun === 'department' ? 'Which department?' : 'Which role?'
  const waiting = lookups.status === 'idle' || lookups.status === 'loading'

  // A workflow this builder has already made keeps the department or role it was made for, and says so: the server ignores a change to it.
  if (scopeMade) {
    return (
      <div className="space-y-1">
        <p className="text-sm font-medium text-foreground">{question}</p>
        <p className="text-sm text-foreground">{chosenName ?? (waiting ? 'Loading…' : 'The one you chose')}</p>
      </div>
    )
  }

  if (lookups.status === 'failed') {
    return (
      <div className="space-y-2">
        <p className="text-sm font-medium text-foreground">{question}</p>
        <p className="text-sm text-foreground">{noun === 'department' ? 'The list of departments' : 'The list of roles'} could not be loaded.</p>
        <Button type="button" variant="outline" onClick={lookups.retry} className="min-h-10 sm:min-h-8">Try again</Button>
      </div>
    )
  }

  // The host screen already decided which one: it is shown, not offered.
  if (fixed) {
    return (
      <div className="space-y-1">
        <p className="text-sm font-medium text-foreground">{question}</p>
        <p className="text-sm text-foreground">{chosenName ?? (waiting ? 'Loading…' : 'The one this screen is for')}</p>
      </div>
    )
  }

  return (
    <Field id={ids.scopeRef} label={question} required problem={problemOf(keys.scopeRef)}>
      {(control) => (
        <ChoicePicker
          control={control}
          value={draft.scopeRef === null ? null : String(draft.scopeRef)}
          valueLabel={waiting ? 'Loading…' : undefined}
          disabled={readOnly || waiting}
          placeholder={noun === 'department' ? 'Choose a department…' : 'Choose a role…'}
          searchLabel={noun === 'department' ? 'Search departments' : 'Search roles'}
          items={list.map((c) => ({ id: String(c.id), label: c.name }))}
          emptyText={noun === 'department' ? 'This organisation has no departments yet.' : 'This organisation has no roles yet.'}
          onChoose={(id) => update((d) => ({ ...d, scopeRef: Number(id) }))}
        />
      )}
    </Field>
  )
}

export function WhoSection() {
  const { draft, registry, update, problemOf, lookups, scopeLabel, scopeLocked, scopeMade, editing, allowedScopes, defaults, readOnly } = useForm()
  const scopes = offeredScopes(registry, allowedScopes)
  const scope = draft.scopeType
  const needsRef = scopeNeedsRef(scope) && !editing
  const { ensure } = lookups

  // The department and role lists are asked for only once one of them is wanted.
  useEffect(() => {
    if (needsRef) ensure()
  }, [needsRef, ensure])

  return (
    <Section id="wfb-who" title="Who is it for?">
      {scopeLocked ? (
        <div className="space-y-1">
          <p className="text-sm font-medium text-foreground">{editing ? scopeLabel : SCOPE_LABEL[scope]}</p>
          {scopeMade && <p className="text-sm text-muted-foreground">Who a workflow is for cannot be changed once it is made. To change it, make a new workflow.</p>}
        </div>
      ) : (
        <Field id={ids.scope} labelledBy="wfb-who-title" problem={problemOf(keys.scope)}>
          {(control) => (
            <SelectBox
              {...control}
              name="scope"
              value={scope}
              disabled={readOnly}
              onChange={(event) => update((d) => changeScope(d, event.target.value as AutomationScopeType, defaults))}
            >
              {scopes.map((s) => <option key={s} value={s}>{SCOPE_LABEL[s]}</option>)}
              {!scopes.includes(scope) && <option value={scope}>{SCOPE_LABEL[scope]}</option>}
            </SelectBox>
          )}
        </Field>
      )}
      <p className="break-words text-sm text-muted-foreground" aria-live="polite">{SCOPE_REACH[scope]}</p>
      {needsRef && scope === 'department' && <RefPicker list={lookups.data.departments} noun="department" />}
      {needsRef && scope === 'role' && <RefPicker list={lookups.data.profiles} noun="role" />}
    </Section>
  )
}
