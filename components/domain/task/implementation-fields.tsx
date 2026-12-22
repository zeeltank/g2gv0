'use client'

/**
 * The "Customer implementation" part of the project form: a switch, and, when it is on, the Customer and "Part of" pickers.
 *
 * A customer implementation is the set-up work for one customer. It needs a customer organisation, and it may be part of a main project (an ordinary project of the same organisation). The
 * choices come from the server's `implementation-options` route and are loaded the first time the section is needed, not with the form. Against a server that does not have the route (a 404)
 * the section says it is not available and the rest of the form is untouched. The rules (what is required, what the request carries) are in project-form-model.ts.
 *
 * The switch is offered only when a project is being created: the kind of a project never changes once it is saved, so a customer implementation being edited shows its two fields without one
 * and an ordinary project being edited shows nothing here.
 */

import { useId } from 'react'
import { Info } from 'lucide-react'
import { Select } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { todayDay } from '@/lib/gantt/dates'
import type { SupportProjectOptions } from '@/types/project-links'
import { CustomerPicker, type CustomerSearch } from './customer-picker'
import { parentNote, type ImplementationState } from './project-form-model'
import { NOTE } from './project-look'

export type OptionsPhase = 'idle' | 'loading' | 'ready' | 'unavailable' | 'error'

export const UNAVAILABLE_FORM_TEXT = 'Customer implementations are not available yet. A project can still be created without one.'

export function ImplementationFields({ state, onChange, canSwitch, phase, options, error, onRetry, search, start, due, selfId }: {
  state: ImplementationState
  onChange: (next: ImplementationState) => void
  /** A new project: the switch is drawn. Editing: it is not (the kind never changes). */
  canSwitch: boolean
  phase: OptionsPhase
  options: SupportProjectOptions | null
  error: string
  onRetry: () => void
  /** The customers whose name has this text in it, asked of the server as the person types. */
  search: (text: string) => Promise<CustomerSearch>
  /** The form's dates, for the soft note about the main project's window. */
  start: string
  due: string
  /** The project being edited: it is never offered as its own main project. */
  selfId?: string
}) {
  const switchId = useId()
  const customerId = useId()
  const mains = (options?.main_projects ?? []).filter((project) => String(project.id) !== selfId)
  const main = mains.find((project) => String(project.id) === state.parentId) ?? null
  const note = parentNote(main, start, due, todayDay())
  const unavailable = phase === 'unavailable'
  // The chosen main project is always among the choices, so an edit never shows "Not part of a main project" while it still is.
  const parentChoices = [
    { value: '', label: 'Not part of a main project' },
    ...(state.parentId !== '' && !main ? [{ value: state.parentId, label: state.parentName || 'This main project' }] : []),
    ...mains.map((project) => ({ value: String(project.id), label: project.name })),
  ]

  return (
    <div className="space-y-4 border-t border-border/60 pt-5">
      {canSwitch ? (
        <div className="flex items-start gap-3">
          <Switch id={switchId} size="sm" checked={state.on} disabled={unavailable} onChange={(event) => onChange({ ...state, on: event.target.checked })} className="mt-0.5 shrink-0" />
          <label htmlFor={switchId} className="min-w-0 cursor-pointer">
            <span className="block text-sm font-semibold">Customer implementation</span>
            <span className="block text-xs text-muted-foreground">The set-up work for one customer. It can be part of a main project and has its own tasks, tickets and timeline.</span>
          </label>
        </div>
      ) : (
        <p className="text-sm font-semibold">Customer implementation</p>
      )}

      {unavailable && <p role="status" className={NOTE}><Info className="mt-0.5 size-4 shrink-0" strokeWidth={1.5} aria-hidden="true" /><span>{UNAVAILABLE_FORM_TEXT}</span></p>}

      {state.on && phase === 'loading' && <p role="status" className="text-sm text-muted-foreground">Loading the customers…</p>}

      {state.on && phase === 'error' && (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
          <span className="text-foreground">{error}</span>
          <button type="button" onClick={onRetry} className="rounded-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50">Try again</button>
        </div>
      )}

      {state.on && phase === 'ready' && options && (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor={customerId} className="block text-sm font-semibold">Customer *</label>
            <CustomerPicker
              id={customerId}
              value={state.customerId}
              valueName={state.customerName}
              initial={options.customers.map((item) => ({ id: String(item.id), name: item.name }))}
              initialCapped={options.customers_capped === true}
              search={search}
              triggerClassName="h-11 rounded-xl bg-background/50 px-4 sm:h-11"
              onChange={(id, name) => onChange({ ...state, customerId: id, customerName: name })}
            />
          </div>
          <div className="space-y-1.5">
            <span className="block text-sm font-semibold">Part of (main project)</span>
            <Select
              aria-label="Part of (main project)"
              value={state.parentId}
              placeholder="Not part of a main project"
              options={parentChoices}
              onChange={(id) => onChange({ ...state, parentId: id, parentName: mains.find((project) => String(project.id) === id)?.name ?? '' })}
              className="h-11 rounded-xl"
            />
            {note && <p className="flex items-start gap-1.5 text-xs text-muted-foreground"><Info className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" /><span>{note}</span></p>}
          </div>
        </div>
      )}
    </div>
  )
}
