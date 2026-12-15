'use client'

/**
 * "More options": the few things most people never change, folded away until they are wanted.
 *
 *   - what to do if the last run is still going, and what to do about a run the clock missed (with how late is still fine, in words): these two belong to a SCHEDULE; the engine
 *     only reads them there, so they are drawn only for one. A workflow started by hand or by an event has no "last run still going" rule and no clock to miss.
 *   - how many times to try again when a step fails, and when to stop trying: for every workflow.
 *
 * Every choice has a sentence under it in plain words. The values start as the server's own defaults, so leaving this closed is always a sensible answer.
 */
import { ChevronDown, ChevronRight } from 'lucide-react'
import { ids, keys } from '@/lib/automation/builder/errors'
import { graceWords, MISFIRE_CHOICES, OVERLAP_CHOICES, pauseWords, RETRY_CHOICES } from '@/lib/automation/builder/settings'
import type { MisfirePolicy, OverlapPolicy } from '@/lib/platform/automations'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { CONTROL, Field, NATIVE_COLOURS, SelectBox } from './fields'
import { useForm } from './form-context'

export function OptionsSection({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const { draft, update, problemOf, readOnly } = useForm()
  const s = draft.settings
  const schedule = draft.trigger.kind === 'schedule'
  const overlap = OVERLAP_CHOICES.find((c) => c.value === s.overlap)
  const misfire = MISFIRE_CHOICES.find((c) => c.value === s.misfire)
  const set = (change: Partial<typeof s>) => update((d) => ({ ...d, settings: { ...d.settings, ...change } }))

  return (
    <section aria-labelledby="wfb-options-title" className="space-y-4 border-t border-border pt-6">
      <h3 id="wfb-options-title" className="text-base font-medium text-foreground">
        <button
          id={ids.optionsToggle}
          type="button"
          aria-expanded={open}
          aria-controls="wfb-options-body"
          onClick={onToggle}
          className="-mx-1 flex min-h-10 w-full items-center gap-2 rounded-lg px-1 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:min-h-8"
        >
          {open ? <ChevronDown className="size-4 flex-none text-muted-foreground" aria-hidden="true" /> : <ChevronRight className="size-4 flex-none text-muted-foreground" aria-hidden="true" />}
          More options
        </button>
      </h3>
      {open && (
        <div id="wfb-options-body" className="space-y-5">
          {schedule && (
            <>
              <Field id={ids.setting('overlap')} label="If the last run is still going" hint={overlap?.help} problem={problemOf(keys.setting('overlap'))}>
                {(control) => (
                  <SelectBox {...control} name="overlap" value={s.overlap} disabled={readOnly} onChange={(e) => set({ overlap: e.target.value as OverlapPolicy })}>
                    {OVERLAP_CHOICES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                  </SelectBox>
                )}
              </Field>
              <Field id={ids.setting('misfire')} label="If the clock missed a run" hint={misfire?.help} problem={problemOf(keys.setting('misfire'))}>
                {(control) => (
                  <SelectBox {...control} name="misfire" value={s.misfire} disabled={readOnly} onChange={(e) => set({ misfire: e.target.value as MisfirePolicy })}>
                    {MISFIRE_CHOICES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                  </SelectBox>
                )}
              </Field>
              {s.misfire === 'fire_once' && (
                <Field id={ids.setting('misfire_grace_min')} label="How late is still fine, in minutes" hint={graceWords(s.graceMin) || undefined} problem={problemOf(keys.setting('misfire_grace_min'))} className="sm:max-w-48">
                  {(control) => (
                    <Input {...control} name="grace" type="number" inputMode="numeric" min={0} max={1440} step={1} autoComplete="off" disabled={readOnly} value={s.graceMin} onChange={(e) => set({ graceMin: e.target.value })} className={cn(CONTROL, NATIVE_COLOURS)} />
                  )}
                </Field>
              )}
            </>
          )}
          <Field id={ids.setting('retries')} label="If a step fails" hint="Only for a failure that may pass, such as a system that is busy." problem={problemOf(keys.setting('retries'))}>
            {(control) => (
              <SelectBox {...control} name="retries" value={s.retries} disabled={readOnly} onChange={(e) => set({ retries: e.target.value })}>
                {RETRY_CHOICES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </SelectBox>
            )}
          </Field>
          <Field id={ids.setting('pause_after_failures')} label="Pause it after this many failed runs in a row" hint={pauseWords(s.pauseAfter) || undefined} problem={problemOf(keys.setting('pause_after_failures'))} className="sm:max-w-48">
            {(control) => (
              <Input {...control} name="pause-after" type="number" inputMode="numeric" min={0} max={20} step={1} autoComplete="off" disabled={readOnly} value={s.pauseAfter} onChange={(e) => set({ pauseAfter: e.target.value })} className={cn(CONTROL, NATIVE_COLOURS)} />
            )}
          </Field>
        </div>
      )}
    </section>
  )
}
