'use client'

/**
 * The form, read from the top: what the whole thing says, what it is called, then the four parts of the sentence (who it is for, when it starts, only if, what should happen),
 * the options folded away, and the check at the bottom.
 *
 * `top` is whatever must come before everything else (the summary of what stopped a save, a notice); the form does not know about saving.
 */
import type { ReactNode } from 'react'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { MAX_DESCRIPTION_LENGTH, MAX_NAME_LENGTH } from '@/lib/automation/builder/draft'
import { ids, keys } from '@/lib/automation/builder/errors'
import { cn } from '@/lib/utils'
import { ConditionsSection } from './conditions-section'
import { CONTROL, Field, NATIVE_COLOURS } from './fields'
import { useForm } from './form-context'
import { OptionsSection } from './options-section'
import { StepsSection } from './steps-section'
import { SentenceBox, TryItPanel } from './try-it-panel'
import { WhenSection } from './when-section'
import { WhoSection } from './who-section'

export function BuilderForm({ top, optionsOpen, onToggleOptions }: { top: ReactNode; optionsOpen: boolean; onToggleOptions: () => void }) {
  const { draft, update, problemOf, readOnly } = useForm()

  return (
    <div id={ids.form} tabIndex={-1} className="space-y-6 outline-none">
      {top}
      <SentenceBox />
      <div className="space-y-4">
        <Field id={ids.name} label="Name" required hint="Shown in the list and in the history of its runs." problem={problemOf(keys.name)}>
          {(control) => (
            <Input {...control} name="name" type="text" autoComplete="off" maxLength={MAX_NAME_LENGTH} disabled={readOnly} placeholder="For example, Friday report reminder…" value={draft.name} onChange={(e) => update((d) => ({ ...d, name: e.target.value }))} className={cn(CONTROL, NATIVE_COLOURS)} />
          )}
        </Field>
        <Field id={ids.description} label="What it is for (optional)" problem={problemOf(keys.description)}>
          {(control) => (
            <Textarea {...control} name="description" rows={2} maxLength={MAX_DESCRIPTION_LENGTH} autoComplete="off" disabled={readOnly} value={draft.description} onChange={(e) => update((d) => ({ ...d, description: e.target.value }))} className={cn('text-base sm:text-sm', NATIVE_COLOURS)} />
          )}
        </Field>
      </div>
      <WhoSection />
      <WhenSection />
      <ConditionsSection />
      <StepsSection />
      <OptionsSection open={optionsOpen} onToggle={onToggleOptions} />
      <TryItPanel />
    </div>
  )
}
