'use client'

/**
 * The implementation steps of a product, or of one customer before it starts: a short ordered list a person can rename, reorder, add to and take from.
 */

import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import type { ImplementationStepTemplate } from '@/types/customer-products'

export const MAX_STEPS = 50
const MAX_DAY = 730

export const blankStep = (): ImplementationStepTemplate => ({ title: '', customerLabel: null, customerVisible: true, needsCustomer: false, offsetDays: null })

/** Why these steps cannot be saved, or null. */
export function stepsProblem(steps: ImplementationStepTemplate[]): string | null {
  if (steps.some((step) => !step.title.trim())) return 'Give every step a name, or remove the empty one.'
  if (steps.some((step) => step.offsetDays !== null && (!Number.isInteger(step.offsetDays) || step.offsetDays < 0 || step.offsetDays > MAX_DAY))) {
    return `A step day is a whole number from 0 to ${MAX_DAY}.`
  }
  return null
}

export const cleanSteps = (steps: ImplementationStepTemplate[]): ImplementationStepTemplate[] =>
  steps.map((step) => ({ ...step, title: step.title.trim(), customerLabel: step.customerLabel?.trim() || null }))

export function StepsEditor({ steps, onChange, disabled = false }: {
  steps: ImplementationStepTemplate[]
  onChange: (steps: ImplementationStepTemplate[]) => void
  disabled?: boolean
}) {
  const change = (index: number, patch: Partial<ImplementationStepTemplate>) => onChange(steps.map((step, i) => (i === index ? { ...step, ...patch } : step)))
  const move = (index: number, by: -1 | 1) => {
    const next = [...steps]
    const [step] = next.splice(index, 1)
    next.splice(index + by, 0, step)
    onChange(next)
  }

  return (
    <div className="space-y-2">
      {steps.length === 0 && <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">No steps yet. Add the first one.</p>}
      {steps.length > 0 && (
        <ol className="space-y-2" aria-label="Steps">
          {steps.map((step, index) => {
            const n = index + 1
            return (
              <li key={index} className="rounded-lg border border-border p-3">
                <div className="flex items-start gap-2">
                  <span aria-hidden="true" className="w-6 shrink-0 pt-1.5 text-right text-sm tabular-nums text-muted-foreground">{n}.</span>
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_5.5rem]">
                      <Input aria-label={`Step ${n} name`} placeholder="Step name…" value={step.title} maxLength={191} disabled={disabled} onChange={(event) => change(index, { title: event.target.value })} />
                      <Input aria-label={`Step ${n}: what the customer reads`} placeholder="Customer label (optional)…" value={step.customerLabel ?? ''} maxLength={191} disabled={disabled} onChange={(event) => change(index, { customerLabel: event.target.value || null })} />
                      <Input
                        aria-label={`Step ${n}: due this many days after the start`}
                        title="Days after the start. Leave empty to spread the steps evenly."
                        placeholder="Day"
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={MAX_DAY}
                        value={step.offsetDays ?? ''}
                        disabled={disabled}
                        onChange={(event) => change(index, { offsetDays: event.target.value === '' ? null : Number(event.target.value) })}
                      />
                    </div>
                    <div className="flex flex-wrap gap-x-5 gap-y-2">
                      <label className="flex items-center gap-2 text-sm text-foreground">
                        <Checkbox size="sm" checked={step.customerVisible} disabled={disabled} onCheckedChange={(checked) => change(index, { customerVisible: checked })} />
                        Customer sees it
                      </label>
                      <label className="flex items-center gap-2 text-sm text-foreground">
                        <Checkbox size="sm" checked={step.needsCustomer} disabled={disabled} onCheckedChange={(checked) => change(index, { needsCustomer: checked })} />
                        Needs something from the customer
                      </label>
                    </div>
                  </div>
                  {!disabled && (
                    <div className="flex shrink-0 flex-col gap-1 sm:flex-row">
                      <Button type="button" size="icon-sm" variant="ghost" aria-label={`Move step ${n} up`} disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp className="size-4" aria-hidden="true" /></Button>
                      <Button type="button" size="icon-sm" variant="ghost" aria-label={`Move step ${n} down`} disabled={index === steps.length - 1} onClick={() => move(index, 1)}><ArrowDown className="size-4" aria-hidden="true" /></Button>
                      <Button type="button" size="icon-sm" variant="ghost" aria-label={`Remove step ${n}`} onClick={() => onChange(steps.filter((_, i) => i !== index))}><Trash2 className="size-4" aria-hidden="true" /></Button>
                    </div>
                  )}
                </div>
              </li>
            )
          })}
        </ol>
      )}
      {!disabled && (
        <Button type="button" variant="outline" size="sm" disabled={steps.length >= MAX_STEPS} onClick={() => onChange([...steps, blankStep()])}>
          <Plus className="mr-1 size-4" aria-hidden="true" /> Add step
        </Button>
      )}
    </div>
  )
}
