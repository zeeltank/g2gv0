'use client'

/**
 * "Organization (optional)" on the project form: the CRM organization this project is connected to, chosen from a box that opens a list with a search field.
 *
 * The list is the CRM's own (`GET /crm/organizations`, ten at a time, the server searching as you type 250 ms after the last key), so a tenant with thousands of companies is searched, not
 * scrolled. It is drawn in place, not through a portal: inside the form's dialog a portalled list fights the dialog's focus trap (`SearchableSelect` and the old customer picker are built the
 * same way). Keys: Enter or Down opens it; Up and Down move; Enter chooses; Escape closes and returns to the box; Tab leaves.
 *
 * A person without CRM rights is refused that list (403, or 404 when the server does not have it). The field then says it is not available and cannot be changed, and the form sends no
 * organization key at all, so saving the project can never change the connection (`lib/task/project-organization.ts` holds the three rules). `useOrganizationPicker` asks once when the form opens
 * and the form keeps the answer for the whole wizard, because the field is only drawn on its first step and the answer is needed on the last.
 */

import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { Building2, Check, ChevronDown, Search, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { getLaravelContext, isLaravelContextReady, type LaravelContext } from '@/lib/laravel-context'
import { availabilityAfter, type OrganizationAvailability, type OrganizationChoice } from '@/lib/task/project-organization'
import { cn } from '@/lib/utils'
import { crmService } from '@/services/crm'

/** How many organizations the list shows at a time, and how long the person must stop typing before the server is asked. */
const PAGE = 10
const WAIT_MS = 250

export interface OrganizationSearch {
  choices: OrganizationChoice[]
  /** More than the list shows matched: say so, so a short list never reads as "that is all of them". */
  capped: boolean
}

async function ask(context: LaravelContext, text: string): Promise<OrganizationSearch> {
  const response = await crmService.getOrganizations(context, { perPage: PAGE, search: text || undefined, sortBy: 'name', sortDir: 'asc' })
  const items = Array.isArray(response.data?.items) ? response.data.items : []
  const total = response.data?.pagination?.total ?? items.length
  return { choices: items.map((item) => ({ id: String(item.id), name: item.name })), capped: total > items.length }
}

export interface OrganizationPicker {
  availability: OrganizationAvailability
  /** The first organizations of the list, asked for when the form opened. */
  initial: OrganizationChoice[]
  initialCapped: boolean
  search: (text: string) => Promise<OrganizationSearch>
  /** Ask again after a failure that was not a refusal. */
  retry: () => void
}

/** Asks the organizations list once when the form opens (and again on `retry`); what the answer says is the field's availability. */
export function useOrganizationPicker(open: boolean): OrganizationPicker {
  const [availability, setAvailability] = useState<OrganizationAvailability>('checking')
  const [initial, setInitial] = useState<OrganizationChoice[]>([])
  const [initialCapped, setInitialCapped] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!open) return
    let active = true
    queueMicrotask(() => { if (active) setAvailability('checking') })
    const context = getLaravelContext()
    if (!isLaravelContextReady(context)) {
      queueMicrotask(() => { if (active) setAvailability('error') })
      return () => { active = false }
    }
    ask(context, '')
      .then((answer) => { if (active) { setInitial(answer.choices); setInitialCapped(answer.capped); setAvailability('ready') } })
      .catch((reason: unknown) => { if (active) setAvailability(availabilityAfter(reason)) })
    return () => { active = false }
  }, [open, attempt])

  const search = useCallback((text: string) => ask(getLaravelContext(), text), [])
  const retry = useCallback(() => setAttempt((value) => value + 1), [])
  return { availability, initial, initialCapped, search, retry }
}

const triggerClass = 'flex h-11 w-full items-center gap-2 rounded-xl border border-input bg-background/50 pl-4 pr-10 text-left text-sm focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20 disabled:cursor-not-allowed disabled:opacity-60'

export function ProjectOrganizationField({ value, onChange, picker, editing, label = 'Organization (optional)', noneText = 'No organization', labelClassName = 'mb-1.5 flex items-center gap-2 text-sm font-semibold', triggerClassName }: {
  value: OrganizationChoice | null
  onChange: (choice: OrganizationChoice | null) => void
  picker: OrganizationPicker
  /** An existing project is being edited: the hint of an unavailable field says the connection stays as it is. */
  editing: boolean
  /** Another form that uses the same box (the task form asks for the "Customer") gives its own words and sizes. Left out, the project form's own. */
  label?: string
  noneText?: string
  labelClassName?: string
  triggerClassName?: string
}) {
  const labelId = useId()
  const hintId = useId()
  const listId = useId()
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const ticket = useRef(0)
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [active, setActive] = useState(0)
  const [found, setFound] = useState<OrganizationSearch | null>(null)
  const [searching, setSearching] = useState(false)
  const [failure, setFailure] = useState('')

  const { search } = picker
  const typed = text.trim()
  const usable = picker.availability === 'ready'
  const shown: OrganizationChoice[] = typed === '' ? picker.initial : found?.choices ?? []
  const capped = typed === '' ? picker.initialCapped : found?.capped ?? false

  // One search at a time, after a short pause in typing; an answer that arrives after a newer word was typed (or after the list closed) is dropped.
  useEffect(() => {
    if (!open || typed === '') return
    const mine = ++ticket.current
    const timer = setTimeout(() => {
      setSearching(true)
      setFailure('')
      search(typed)
        .then((answer) => { if (ticket.current === mine) { setFound(answer); setActive(0) } })
        .catch((reason: unknown) => { if (ticket.current === mine) { setFound(null); setFailure(reason instanceof Error && reason.message ? reason.message : 'The organizations could not be searched.') } })
        .finally(() => { if (ticket.current === mine) setSearching(false) })
    }, WAIT_MS)
    return () => { clearTimeout(timer) }
  }, [open, typed, search])

  const close = useCallback((returnFocus: boolean) => {
    ticket.current += 1
    setOpen(false)
    setText('')
    setFound(null)
    setSearching(false)
    setFailure('')
    if (returnFocus) trigger.current?.focus()
  }, [])

  useEffect(() => {
    if (!open) return
    const onDown = (event: MouseEvent) => { if (!root.current?.contains(event.target as Node)) close(false) }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open, close])

  const choose = (choice: OrganizationChoice) => {
    onChange(choice)
    close(true)
  }

  // Escape closes the LIST, not the form around it. The form's dialog (Radix) listens for Escape on the document in the capture phase, before any handler of React's could stop it, and would
  // throw away everything typed on the other steps; a listener on the window in the capture phase comes before that one.
  useEffect(() => {
    if (!open) return
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      close(true)
    }
    window.addEventListener('keydown', onEscape, true)
    return () => window.removeEventListener('keydown', onEscape, true)
  }, [open, close])

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((current) => Math.max(0, Math.min(shown.length - 1, current + (event.key === 'ArrowDown' ? 1 : -1))))
    } else if (event.key === 'Enter' && shown[active]) {
      event.preventDefault()
      choose(shown[active])
    }
  }

  const hint = picker.availability === 'unavailable'
    ? (editing ? 'Not available with your access. The organization of this project stays as it is.' : 'Not available with your access.')
    : picker.availability === 'error'
      ? 'The organizations could not be loaded.'
      : null

  return (
    <div>
      <span id={labelId} className={labelClassName}>{label}</span>
      <div ref={root} className="relative" onKeyDown={open ? onKeyDown : undefined}>
        <button
          ref={trigger}
          type="button"
          role="combobox"
          aria-labelledby={labelId}
          aria-describedby={hint ? hintId : undefined}
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-haspopup="listbox"
          disabled={!usable}
          onClick={() => (open ? close(false) : setOpen(true))}
          onKeyDown={(event) => { if (!open && (event.key === 'ArrowDown' || event.key === 'Enter')) { event.preventDefault(); setOpen(true) } }}
          className={cn(triggerClass, triggerClassName)}
        >
          <Building2 className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />
          <span className={cn('min-w-0 flex-1 truncate', value === null && 'text-muted-foreground')}>
            {value !== null ? value.name : picker.availability === 'checking' ? 'Loading organizations…' : usable ? noneText : 'None'}
          </span>
        </button>
        {value !== null && usable ? (
          <button
            type="button"
            aria-label="Remove organization"
            title="Remove organization"
            onClick={() => { onChange(null); trigger.current?.focus() }}
            className="absolute right-2 top-1/2 flex size-7 -translate-y-1/2 max-sm:size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20"
          >
            <X className="size-4" strokeWidth={1.5} aria-hidden="true" />
          </button>
        ) : (
          <ChevronDown className={cn('pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground', open && 'rotate-180')} strokeWidth={1.5} aria-hidden="true" />
        )}

        {open && (
          <div className="absolute z-20 mt-1 w-full overflow-hidden rounded-lg border border-border bg-popover text-popover-foreground shadow-md">
            <div className="relative border-b border-border p-2">
              <Search className="pointer-events-none absolute left-5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />
              <input
                type="search"
                autoFocus
                autoComplete="off"
                spellCheck={false}
                name="organization-search"
                aria-label="Search organizations"
                aria-controls={listId}
                aria-activedescendant={shown[active] ? `${listId}-${active}` : undefined}
                value={text}
                onChange={(event) => { setText(event.target.value); setActive(0) }}
                placeholder="Type part of the name…"
                className="h-9 w-full rounded-md border border-input bg-transparent pl-8 pr-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-primary/50 focus-visible:ring-4 focus-visible:ring-primary/10"
              />
            </div>

            <div id={listId} role="listbox" aria-label="Organizations" className="max-h-56 overflow-y-auto overscroll-contain p-1">
              {shown.map((choice, index) => (
                <button
                  key={choice.id}
                  id={`${listId}-${index}`}
                  type="button"
                  role="option"
                  aria-selected={value?.id === choice.id}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => choose(choice)}
                  className={cn(
                    'flex min-h-9 w-full items-center justify-between gap-2 rounded-md px-3 py-1.5 text-left text-sm transition-colors focus-visible:outline-none',
                    index === active && 'bg-muted',
                    value?.id === choice.id && 'font-medium',
                  )}
                >
                  <span className="min-w-0 truncate">{choice.name}</span>
                  {value?.id === choice.id && <Check className="size-4 shrink-0 text-primary" strokeWidth={1.5} aria-hidden="true" />}
                </button>
              ))}
              {shown.length === 0 && !searching && failure === '' && (
                <p className="px-3 py-4 text-center text-sm text-muted-foreground">{typed === '' ? 'There are no organizations yet.' : 'No organization has that in its name.'}</p>
              )}
              {searching && <p role="status" className="px-3 py-4 text-center text-sm text-muted-foreground">Searching…</p>}
              {failure !== '' && <p role="alert" className="px-3 py-4 text-center text-sm text-destructive">{failure} Type again to retry.</p>}
            </div>

            {/* What the search found, for a screen reader: the list changes under the person's hands while they type. */}
            <p role="status" className="sr-only">{!searching && failure === '' ? `${shown.length} ${shown.length === 1 ? 'organization' : 'organizations'} found.` : ''}</p>
            {capped && !searching && failure === '' && (
              <p className="border-t border-border px-3 py-1.5 text-xs text-muted-foreground">Showing the first {shown.length}. Type more of the name to narrow it down.</p>
            )}
          </div>
        )}
      </div>

      {hint !== null && (
        <p id={hintId} className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {hint}
          {picker.availability === 'error' && <Button type="button" variant="ghost" size="xs" onClick={picker.retry}>Try again</Button>}
        </p>
      )}
    </div>
  )
}
