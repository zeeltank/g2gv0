'use client'

/**
 * One step of "What should happen?": what it does, the details it needs, and (behind a button, until used) a condition for this step alone.
 *
 * A step can be moved up or down and removed with buttons, so nothing needs a drag, and moving or removing one moves the sentences the server filed under the steps with it
 * (`stepsMoved`), so a sentence about step 3 never ends up under step 2. A step that no longer fits the workflow (a step that changes shared records, after the workflow was made a
 * personal one) stays in the list, marked and explained, and is not silently thrown away.
 *
 * "Wait" is drawn as a sentence ("Wait 2 days, then carry on") with its own limit: the registry counts the largest wait in minutes whatever the unit is, which is not how anyone
 * thinks of "30 days", so the box is limited by the unit chosen.
 */
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { addCondition, changeStepType, factsOf, moveStep, removeStep, updateStep, type StepDraft } from '@/lib/automation/builder/draft'
import { afterRemoval, afterSwap, ids, keys } from '@/lib/automation/builder/errors'
import { factChips } from '@/lib/automation/builder/facts'
import { humanize, moduleLabel } from '@/lib/automation/builder/labels'
import { actionOf, actionsFor, groupByModule, triggerHasSubject, triggerOf, waitMax, whyActionNotOffered } from '@/lib/automation/builder/offers'
import type { RegistryAction } from '@/lib/platform/automations'
import { cn } from '@/lib/utils'
import { ChoicePicker, type ChoiceItem } from './choice-picker'
import { ConditionRows } from './conditions-editor'
import { CONTROL, Field, NATIVE_COLOURS, ProblemLine, SelectBox } from './fields'
import { useForm } from './form-context'
import { ParamField } from './param-field'

const ICON_BUTTON = 'min-h-10 min-w-10 sm:min-h-8 sm:min-w-8'

export function itemOf(action: RegistryAction): ChoiceItem {
  return { id: action.key, label: action.label, hint: action.description || undefined, group: moduleLabel(action.module) }
}

function WaitFields({ index, step }: { index: number; step: StepDraft }) {
  const { problemOf, update, readOnly } = useForm()
  const unit = step.params.unit || 'hours'
  const set = (param: string, value: string) => update((d) => updateStep(d, index, (s) => ({ ...s, params: { ...s.params, [param]: value } })))

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-start gap-3">
        <Field id={ids.stepParam(index, 'amount')} label="Wait for" required problem={problemOf(keys.stepParam(index, 'amount'))} className="w-32">
          {(control) => (
            <Input {...control} name="amount" type="number" inputMode="numeric" step={1} min={1} max={waitMax(unit)} autoComplete="off" disabled={readOnly} value={step.params.amount ?? ''} onChange={(e) => set('amount', e.target.value)} className={cn(CONTROL, NATIVE_COLOURS)} />
          )}
        </Field>
        <Field id={ids.stepParam(index, 'unit')} label="Unit" problem={problemOf(keys.stepParam(index, 'unit'))} className="w-40">
          {(control) => (
            <SelectBox {...control} name="unit" value={unit} disabled={readOnly} onChange={(e) => set('unit', e.target.value)}>
              <option value="minutes">minutes</option>
              <option value="hours">hours</option>
              <option value="days">days</option>
            </SelectBox>
          )}
        </Field>
      </div>
      <p className="text-xs text-muted-foreground">Then it carries on with the next step. It can wait up to 30 days.</p>
    </div>
  )
}

/**
 * A detail the step does not take (a stored workflow whose step changed, a template that is out of date). It is kept and sent as it is, so the server says so beside the step; this
 * gives that sentence a place to be and a way to act on it: the detail is named in words, and can be taken away.
 */
function KeptDetails({ index, step, action }: { index: number; step: StepDraft; action: RegistryAction | null }) {
  const { problemOf, update, readOnly } = useForm()
  if (!action) return null
  const known = new Set(action.params.map((p) => p.key))
  const kept = Object.entries(step.params).filter(([key, value]) => !known.has(key) && value.trim() !== '')
  if (kept.length === 0) return null

  return (
    <div className="space-y-3">
      {kept.map(([key]) => {
        const id = ids.stepParam(index, key)
        const name = humanize(key)

        return (
          <div key={key} id={id} tabIndex={-1} className="space-y-1 rounded-lg border border-border p-3 outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="min-w-0 break-words text-sm text-foreground">{name} is a detail this step does not take.</p>
              <Button
                type="button"
                variant="ghost"
                disabled={readOnly}
                aria-label={`Remove ${name} from step ${index + 1}`}
                onClick={() => update((d) => updateStep(d, index, (s) => ({ ...s, params: Object.fromEntries(Object.entries(s.params).filter(([k]) => k !== key)) })))}
                className="min-h-10 sm:min-h-8"
              >
                Remove
              </Button>
            </div>
            <ProblemLine id={`${id}-problem`} problem={problemOf(keys.stepParam(index, key))} />
          </div>
        )
      })}
    </div>
  )
}

function StepConditions({ index, step }: { index: number; step: StepDraft }) {
  const { draft, registry, update, problemOf, readOnly } = useForm()
  const facts = factsOf(draft, registry)
  const setRows = (when: StepDraft['when']) => update((d) => updateStep(d, index, (s) => ({ ...s, when })))
  const add = () => setRows(addCondition(step.when, facts))

  if (step.when.length === 0) {
    return (
      <div className="space-y-1">
        <Button type="button" variant="ghost" size="sm" disabled={readOnly || facts.length === 0} onClick={add} className="min-h-10 sm:min-h-7">Add a condition to this step</Button>
        <ProblemLine id={`${ids.stepWhen(index)}-problem`} problem={problemOf(keys.stepWhen(index))} />
      </div>
    )
  }

  return (
    <div id={ids.stepWhen(index)} tabIndex={-1} className="space-y-3 outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <p className="text-sm font-medium text-foreground">Only run this step if</p>
      <ConditionRows
        rows={step.when}
        facts={facts}
        onChange={setRows}
        idOf={(i, part) => ids.stepCondition(index, i, part)}
        problemOf={(i, part) => problemOf(keys.stepCondition(index, i, part))}
        noun="condition for step"
        disabled={readOnly}
      />
      <ProblemLine id={`${ids.stepWhen(index)}-problem`} problem={problemOf(keys.stepWhen(index))} />
      <Button type="button" variant="ghost" size="sm" disabled={readOnly || step.when.length >= 10} onClick={add} className="min-h-10 sm:min-h-7">Add another condition</Button>
    </div>
  )
}

export function StepCard({ index, count, step }: { index: number; count: number; step: StepDraft }) {
  const { draft, registry, update, problemOf, stepsMoved, readOnly } = useForm()
  const n = index + 1
  const action = actionOf(registry, step.type)
  const scope = draft.scopeType
  const trigger = draft.trigger.kind === 'event' ? triggerOf(registry, draft.trigger.event) : null
  const chips = factChips({ kind: draft.trigger.kind, trigger, hasSubject: triggerHasSubject(draft.trigger.kind, trigger, scope) })

  const offered = actionsFor(registry, scope)
  const items: ChoiceItem[] = groupByModule(offered).flatMap((g) => g.items).map(itemOf)
  // A step that is already here but is no longer allowed stays in the list, says why, and cannot be picked again.
  if (action && !offered.some((a) => a.key === action.key)) items.push({ ...itemOf(action), disabled: true, reason: whyActionNotOffered(action, scope) ?? undefined })

  const setParam = (param: string, value: string) => update((d) => updateStep(d, index, (s) => ({ ...s, params: { ...s.params, [param]: value } })))

  const remove = () => {
    update((d) => removeStep(d, index))
    stepsMoved(afterRemoval(index))
    // The step the keyboard was on is gone: it goes to the button that adds the next one.
    requestAnimationFrame(() => document.getElementById(ids.addStep)?.focus())
  }

  const move = (delta: -1 | 1) => {
    update((d) => moveStep(d, index, delta))
    stepsMoved(afterSwap(index, index + delta))
  }

  return (
    <li id={ids.step(index)} tabIndex={-1} className="space-y-4 rounded-lg border border-border p-4 outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="min-w-0 break-words text-sm font-medium text-foreground">
          Step {n}
          {action && <span className="font-normal text-muted-foreground">{' · '}{action.label}</span>}
        </h4>
        <div className="flex items-center gap-1">
          <Button type="button" variant="ghost" aria-label={`Move step ${n} up`} disabled={readOnly || index === 0} onClick={() => move(-1)} className={ICON_BUTTON}>
            <ArrowUp className="size-4" aria-hidden="true" />
          </Button>
          <Button type="button" variant="ghost" aria-label={`Move step ${n} down`} disabled={readOnly || index === count - 1} onClick={() => move(1)} className={ICON_BUTTON}>
            <ArrowDown className="size-4" aria-hidden="true" />
          </Button>
          <Button type="button" variant="ghost" aria-label={`Remove step ${n}`} disabled={readOnly} onClick={remove} className={ICON_BUTTON}>
            <Trash2 className="size-4" aria-hidden="true" />
          </Button>
        </div>
      </div>

      <Field id={ids.stepType(index)} label="What it does" required problem={problemOf(keys.step(index, 'type'))}>
        {(control) => (
          <ChoicePicker
            control={control}
            value={step.type === '' ? null : step.type}
            valueLabel={step.type === '' || action ? undefined : humanize(step.type)}
            disabled={readOnly}
            placeholder="Choose what it does…"
            searchLabel={`Search steps for step ${n}`}
            items={items}
            onChoose={(key) => {
              const next = actionOf(registry, key)
              if (next) update((d) => changeStepType(d, index, action, next))
            }}
          />
        )}
      </Field>
      {action?.description && <p className="-mt-2 break-words text-xs text-muted-foreground">{action.description}</p>}
      <ProblemLine id={`${ids.step(index)}-problem`} problem={problemOf(keys.step(index, 'key'))} />

      {action && step.type === 'wait' && <WaitFields index={index} step={step} />}
      {action && step.type !== 'wait' && (
        <div className="space-y-4">
          {action.params.map((def) => (
            <ParamField key={def.key} index={index} stepKey={step.key} def={def} value={step.params[def.key] ?? ''} onChange={(value) => setParam(def.key, value)} chips={chips} />
          ))}
        </div>
      )}

      <KeptDetails index={index} step={step} action={action} />
      <StepConditions index={index} step={step} />
    </li>
  )
}
