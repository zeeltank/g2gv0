'use client'

/**
 * The first thing a person sees when she makes a new workflow: ready-made ones to start from, and "Start from scratch".
 *
 * A ready-made workflow is a complete draft, so choosing one only fills the form in: nothing is saved until she saves, and everything in it can be changed. Each card says what
 * it is called, who it suits, what it does and whom it reaches, which is what she needs to choose between them.
 */
import { Button } from '@/components/ui/button'
import type { RegistryTemplate } from '@/lib/platform/automations'
import { SCOPE_CARD } from '@/lib/automation/builder/labels'

export function StartingChoices({ templates, onTemplate, onScratch }: {
  templates: readonly RegistryTemplate[]
  onTemplate: (template: RegistryTemplate) => void
  onScratch: () => void
}) {
  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-base font-medium text-foreground">How do you want to start?</h3>
        <p className="mt-1 text-sm text-muted-foreground">Pick a ready-made workflow and change whatever you like. Nothing is saved until you save it.</p>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2">
        {templates.map((template) => (
          <li key={template.key} className="min-w-0">
            <button
              type="button"
              onClick={() => onTemplate(template)}
              className="flex h-full min-h-10 w-full touch-manipulation flex-col items-start gap-1.5 rounded-lg border border-border bg-card p-4 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <span className="text-sm font-medium text-foreground">{template.title}</span>
              <span className="break-words text-sm text-muted-foreground">{template.about}</span>
              <span className="mt-auto break-words pt-1 text-xs text-muted-foreground">
                Suits: {template.for}. Reaches: {SCOPE_CARD[template.scope_type].toLowerCase()}.
              </span>
            </button>
          </li>
        ))}
      </ul>
      <Button type="button" variant="outline" onClick={onScratch} className="min-h-10 sm:min-h-8">Start from scratch</Button>
    </div>
  )
}
