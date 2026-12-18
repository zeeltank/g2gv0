'use client'

/**
 * "Only if": the cases the workflow should start in. Without a condition it starts every time; each condition narrows it, and all of them have to hold.
 *
 * It is a section she can read past: nothing but the sentence and "Add a condition" until a condition is added. The facts a condition can test are the ones this workflow really
 * has (what the event carries; today's date and the time it runs), so a condition never asks about something that will be missing.
 */
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { MAX_CONDITIONS } from '@/lib/automation/builder/conditions'
import { addCondition, factsOf } from '@/lib/automation/builder/draft'
import { ids, keys } from '@/lib/automation/builder/errors'
import { ConditionRows } from './conditions-editor'
import { ProblemLine, Section } from './fields'
import { useForm } from './form-context'

export function ConditionsSection() {
  const { draft, registry, update, problemOf, readOnly } = useForm()
  const facts = factsOf(draft, registry)
  const rows = draft.conditions

  return (
    <Section id="wfb-only-if" title="Only if" help={rows.length === 0 ? 'Without a condition it starts every time. Add one to start only in some cases.' : 'All of them have to be true.'}>
      <ProblemLine id="wfb-conditions-problem" problem={problemOf(keys.conditions)} />
      {rows.length > 0 && (
        <div id={ids.conditions} tabIndex={-1} className="outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <ConditionRows
            rows={rows}
            facts={facts}
            onChange={(next) => update((d) => ({ ...d, conditions: next }))}
            idOf={(i, part) => ids.condition(i, part)}
            problemOf={(i, part) => problemOf(keys.condition(i, part))}
            noun="condition"
            disabled={readOnly}
          />
        </div>
      )}
      <Button
        id={ids.addCondition}
        type="button"
        variant="outline"
        disabled={readOnly || facts.length === 0 || rows.length >= MAX_CONDITIONS}
        onClick={() => update((d) => ({ ...d, conditions: addCondition(d.conditions, facts) }))}
        className="min-h-10 sm:min-h-8"
      >
        <Plus className="size-4" aria-hidden="true" />Add a condition
      </Button>
    </Section>
  )
}
