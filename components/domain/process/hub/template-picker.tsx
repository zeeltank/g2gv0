'use client'

import { plural, stepTypeLabel } from '@/lib/process/labels'
import type { CatalogTemplate } from '@/lib/process/types'

/**
 * "Start from a template": the templates that fit this place on the left, and the steps of the one chosen on the right, so a person sees what they are getting before
 * they have it. A template that only says how many steps it has says that.
 */
export function TemplatePicker({ templates, value, onChange }: { templates: CatalogTemplate[]; value: string; onChange: (key: string) => void }) {
  if (templates.length === 0) {
    return <p className="rounded-lg border border-dashed border-border px-4 py-3 text-sm text-muted-foreground">There is no template for this place yet. Start from a blank process, or paste a list.</p>
  }

  const chosen = templates.find((template) => template.key === value) ?? null

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <fieldset className="min-w-0">
        <legend className="sr-only">Template</legend>
        <ul className="max-h-64 space-y-0.5 overflow-y-auto rounded-lg border border-border p-1">
          {templates.map((template) => (
            <li key={template.key}>
              <label className="flex cursor-pointer items-start gap-2 rounded-md px-2 py-2 transition-colors hover:bg-muted has-[:checked]:bg-primary/10 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring">
                <input type="radio" name="template" value={template.key} checked={template.key === value} onChange={() => onChange(template.key)} className="mt-1 accent-primary" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-foreground" title={template.name}>{template.name}</span>
                  <span className="block text-xs tabular-nums text-muted-foreground">{plural(template.step_count, 'step')}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>

      <div aria-live="polite" className="min-w-0 rounded-lg border border-border bg-muted/30 p-3">
        {chosen ? (
          chosen.steps.length > 0 ? (
            <>
              <p className="mb-2 truncate text-sm font-medium text-foreground" title={chosen.name}>{chosen.name}</p>
              <ol className="space-y-1.5">
                {chosen.steps.map((step, index) => (
                  <li key={`${index}-${step.title}`} className="flex gap-2 text-sm">
                    <span className="w-5 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{index + 1}</span>
                    <span className="min-w-0 flex-1">
                      <span className="text-foreground">{step.title}</span>
                      {step.step_type !== 'task' ? <span className="text-muted-foreground">{` · ${stepTypeLabel(step.step_type)}`}</span> : null}
                      {step.actor_hint ? <span className="text-muted-foreground">{` · ${step.actor_hint}`}</span> : null}
                    </span>
                  </li>
                ))}
              </ol>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">{chosen.name} has {plural(chosen.step_count, 'step')}.</p>
          )
        ) : (
          <p className="text-sm text-muted-foreground">Choose a template to see its steps.</p>
        )}
      </div>
    </div>
  )
}
