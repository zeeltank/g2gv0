'use client'

import { Plus, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { IconButton } from '@/components/ui/icon-button'
import { Input } from '@/components/ui/input'
import { Field, NativeSelect } from '@/components/shared/scaffolds'
import {
  AUTO, addOutcome, addParallel, autoTargetKey, isAutoLinked, outgoing, removeOutcome, setNextStep, setOutcome, startOutcomes, stepByKey, stepLabel, targetOptions, type GraphModel,
} from '@/lib/process/steps'
import { Glyph } from '../glyph'

/**
 * "What happens next": where a step goes when it is done.
 *
 * Most steps just go on to the next one in the list, and that is what the select says; choosing another step makes a jump. A decision (and an approval that has been given
 * ways out) lists its ways out, each with a name and a step it goes to, and whoever finishes it picks one. A step that starts several others together lists them. The
 * choices are always the steps of this process: a way out cannot point at anything that is not there.
 */
export function NextStepsEditor({ model, stepKey, onChange, disabled }: { model: GraphModel; stepKey: string; onChange: (next: GraphModel) => void; disabled: boolean }) {
  const step = stepByKey(model, stepKey)
  if (!step) return null

  const outs = outgoing(model, stepKey)
  const options = targetOptions(model, stepKey)
  const autoTarget = autoTargetKey(model, stepKey)
  const outcomes = step.step_type === 'decision' || outs.some((edge) => edge.label)
  const together = !outcomes && outs.length >= 2
  const floor = step.step_type === 'decision' ? 2 : 1

  if (outcomes) {
    return (
      <fieldset className="grid gap-3" disabled={disabled}>
        <legend className="mb-1 text-sm font-medium text-foreground">Ways out</legend>
        <p className="-mt-2 text-xs text-muted-foreground">Whoever finishes this step chooses one</p>
        {outs.map((edge, index) => (
          <div key={index} className="grid items-center gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
            <Input aria-label={`Name of way out ${index + 1}`} autoComplete="off" value={edge.label ?? ''} maxLength={100} placeholder="For example, Yes" onChange={(event) => onChange(setOutcome(model, stepKey, index, { label: event.target.value }))} />
            <NativeSelect aria-label={`Way out ${index + 1} goes to`} value={edge.target_node_key} onChange={(event) => onChange(setOutcome(model, stepKey, index, { target: event.target.value }))}>
              {options.map((option) => (
                <option key={option.value} value={option.value}>
                  Goes to {option.label}
                </option>
              ))}
            </NativeSelect>
            <IconButton type="button" variant="ghost" size="sm" aria-label={`Remove way out ${index + 1}`} disabled={outs.length <= floor} onClick={() => onChange(removeOutcome(model, stepKey, index))}>
              <Glyph icon={X} />
            </IconButton>
          </div>
        ))}
        <Button type="button" variant="ghost" size="sm" className="-ml-2 w-fit text-muted-foreground" onClick={() => onChange(addOutcome(model, stepKey))}>
          <Glyph icon={Plus} />
          Add a way out
        </Button>
      </fieldset>
    )
  }

  if (together) {
    return (
      <fieldset className="grid gap-3" disabled={disabled}>
        <legend className="mb-1 text-sm font-medium text-foreground">Starts together</legend>
        <p className="-mt-2 text-xs text-muted-foreground">All of these start as soon as this step is done</p>
        {outs.map((edge, index) => (
          <div key={index} className="grid items-center gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
            <NativeSelect aria-label={`Step ${index + 1} that starts together`} value={edge.target_node_key} onChange={(event) => onChange(setOutcome(model, stepKey, index, { target: event.target.value }))}>
              {options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </NativeSelect>
            <IconButton type="button" variant="ghost" size="sm" aria-label={`Stop starting step ${index + 1} together`} onClick={() => onChange(removeOutcome(model, stepKey, index))}>
              <Glyph icon={X} />
            </IconButton>
          </div>
        ))}
      </fieldset>
    )
  }

  const current = isAutoLinked(model, stepKey) || outs.length === 0 ? AUTO : outs[0].target_node_key
  const free = options.filter((option) => !outs.some((edge) => edge.target_node_key === option.value))

  return (
    <div className="grid gap-2">
      <Field label="After this step">
        {(control) => (
          <NativeSelect {...control} value={current} disabled={disabled} onChange={(event) => onChange(setNextStep(model, stepKey, event.target.value))}>
            <option value={AUTO}>{autoTarget ? `The next step in the list (${stepLabel(model, autoTarget) === 'End' ? 'the end' : stepLabel(model, autoTarget)})` : 'The next step in the list'}</option>
            {options
              .filter((option) => option.value !== autoTarget)
              .map((option) => (
                <option key={option.value} value={option.value}>
                  Go to {option.label}
                </option>
              ))}
          </NativeSelect>
        )}
      </Field>
      {!disabled ? (
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {step.step_type === 'approval' ? (
            <Button type="button" variant="ghost" size="sm" className="-ml-2 text-muted-foreground" onClick={() => onChange(startOutcomes(model, stepKey))}>
              Name the ways out
            </Button>
          ) : null}
          {free.length > 0 ? (
            <Button type="button" variant="ghost" size="sm" className="-ml-2 text-muted-foreground" onClick={() => onChange(addParallel(model, stepKey, free[0].value))}>
              Also start another step at the same time
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
