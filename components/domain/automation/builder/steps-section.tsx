'use client'

/**
 * "What should happen?": the steps, in the order they happen, and the button that adds one.
 *
 * "Add a step" opens the list of steps this workflow may use, grouped by module with the everyday ones first. Steps that change shared records are not in it for a personal, team or
 * department workflow, and a personal workflow only has the everyday steps. Choosing one adds it with the usual answers filled in and moves the keyboard to it. At the limit the
 * button is off and the form says why.
 */
import { useState } from 'react'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { addStep } from '@/lib/automation/builder/draft'
import { ids, keys } from '@/lib/automation/builder/errors'
import { actionOf, actionsFor, groupByModule } from '@/lib/automation/builder/offers'
import { ChoicePanel } from './choice-picker'
import { ProblemLine, Section } from './fields'
import { useForm } from './form-context'
import { itemOf, StepCard } from './step-card'

export function StepsSection() {
  const { draft, registry, update, problemOf, readOnly } = useForm()
  const [adding, setAdding] = useState(false)
  const max = registry.limits.max_steps
  const atLimit = draft.steps.length >= max
  const items = groupByModule(actionsFor(registry, draft.scopeType)).flatMap((g) => g.items).map(itemOf)

  const choose = (key: string) => {
    const action = actionOf(registry, key)
    if (!action) return
    const newIndex = draft.steps.length
    update((d) => addStep(d, action, max))
    // The keyboard goes to the step that was just added.
    requestAnimationFrame(() => document.getElementById(ids.step(newIndex))?.focus())
  }

  return (
    <Section
      id="wfb-steps-section"
      title="What should happen?"
      help={`In order, one after the other. Up to ${max} steps.`}
    >
      <ProblemLine id="wfb-steps-problem" problem={problemOf(keys.steps)} />
      {draft.steps.length === 0 && <p className="text-sm text-muted-foreground">Add the first step to say what should happen.</p>}
      {draft.steps.length > 0 && (
        <ol id={ids.steps} tabIndex={-1} className="space-y-4 outline-none">
          {draft.steps.map((step, i) => <StepCard key={step.key} index={i} count={draft.steps.length} step={step} />)}
        </ol>
      )}
      <div>
        <Button
          id={ids.addStep}
          type="button"
          variant="outline"
          aria-expanded={adding}
          disabled={readOnly || atLimit}
          onClick={() => setAdding((open) => !open)}
          className="min-h-10 sm:min-h-8"
        >
          <Plus className="size-4" aria-hidden="true" />Add a step
        </Button>
        {atLimit && <p className="mt-2 text-sm text-muted-foreground">You have reached the limit of {max} steps.</p>}
        {adding && !atLimit && <ChoicePanel items={items} onChoose={choose} onClose={(how) => {
          setAdding(false)
          // Escape gives the keyboard back to the button; a choice sends it to the step that was added (above); a press elsewhere leaves it where that press goes.
          if (how === 'escape') document.getElementById(ids.addStep)?.focus()
        }} searchLabel="Search steps to add" emptyText="No step matches that." />}
      </div>
    </Section>
  )
}
