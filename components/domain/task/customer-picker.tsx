'use client'

/**
 * Choose the customer organisation: a box that opens a list with a search field, asking the SERVER as you type.
 *
 * A tenant can have thousands of organisations and the options route answers with the first 50 (and says when there were more), so a list filtered in the browser could not find the 51st. This
 * one starts with those first 50 and, once a word is typed, asks for the organisations that have it in their name. It is not drawn through a portal: inside the side panel a portalled list would
 * fight the panel's focus trap, the same reason `SearchableSelect` is not portalled.
 *
 * Keys: Enter or Down opens it; Up and Down move; Enter chooses; Escape closes and returns to the box; Tab leaves.
 */

import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { Building2, Check, ChevronDown, Search } from 'lucide-react'
import { cn } from '@/lib/utils'
import { explain } from './project-words'

export interface CustomerChoice {
  id: string
  name: string
}

export interface CustomerSearch {
  customers: CustomerChoice[]
  /** More than the list shows matched: say so, so a short list never reads as "that is all of them". */
  capped: boolean
}

export function CustomerPicker({ id, value, valueName, onChange, initial, initialCapped, search, disabled = false, describedBy, invalid = false, triggerClassName }: {
  id?: string
  value: string
  valueName: string
  onChange: (id: string, name: string) => void
  /** The organisations the server lists before anything is typed. */
  initial: readonly CustomerChoice[]
  initialCapped: boolean
  search: (text: string) => Promise<CustomerSearch>
  disabled?: boolean
  describedBy?: string
  invalid?: boolean
  /** Sizes the box to the form it sits in (the project form's controls are taller and rounder than the side panel's); merged over the defaults. */
  triggerClassName?: string
}) {
  const listId = useId()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [active, setActive] = useState(0)
  const [found, setFound] = useState<CustomerSearch | null>(null)
  const [searching, setSearching] = useState(false)
  const [failure, setFailure] = useState('')
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const ticket = useRef(0)

  const typed = text.trim()
  const shown: CustomerChoice[] = typed === '' ? [...initial] : found?.customers ?? []
  const capped = typed === '' ? initialCapped : found?.capped ?? false

  // One search at a time, after a short pause in typing; an answer that arrives after a newer word was typed is dropped.
  useEffect(() => {
    if (!open || typed === '') return
    const mine = ++ticket.current
    const timer = setTimeout(() => {
      setSearching(true)
      setFailure('')
      search(typed)
        .then((answer) => { if (ticket.current === mine) { setFound(answer); setActive(0) } })
        .catch((reason: unknown) => { if (ticket.current === mine) { setFound(null); setFailure(explain(reason, 'The organisations could not be searched.')) } })
        .finally(() => { if (ticket.current === mine) setSearching(false) })
    }, 250)
    return () => { clearTimeout(timer) }
  }, [open, typed, search])

  useEffect(() => {
    if (!open) return
    const onDown = (event: MouseEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  const close = useCallback((returnFocus: boolean) => {
    ticket.current += 1
    setOpen(false)
    setText('')
    setFound(null)
    setSearching(false)
    setFailure('')
    if (returnFocus) trigger.current?.focus()
  }, [])

  const choose = (choice: CustomerChoice) => {
    onChange(choice.id, choice.name)
    close(true)
  }

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      close(true)
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((current) => Math.max(0, Math.min(shown.length - 1, current + (event.key === 'ArrowDown' ? 1 : -1))))
    } else if (event.key === 'Enter' && shown[active]) {
      event.preventDefault()
      choose(shown[active])
    }
  }

  return (
    <div ref={root} className="relative" onKeyDown={open ? onKeyDown : undefined}>
      <button
        ref={trigger}
        id={id}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-haspopup="listbox"
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        disabled={disabled}
        onClick={() => (open ? close(false) : setOpen(true))}
        onKeyDown={(event) => { if (!open && (event.key === 'ArrowDown' || event.key === 'Enter')) { event.preventDefault(); setOpen(true) } }}
        className={cn(
          'flex h-10 w-full items-center gap-2 rounded-lg border border-input bg-transparent px-3 text-left text-sm text-foreground sm:h-8',
          'transition-colors hover:bg-muted/50 focus-visible:border-primary/50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/10 disabled:cursor-not-allowed disabled:opacity-50',
          invalid && 'border-destructive',
          triggerClassName,
        )}
      >
        <Building2 className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />
        <span className={cn('min-w-0 flex-1 truncate', value === '' && 'text-muted-foreground')}>{value === '' ? 'Choose an organisation' : valueName || 'This organisation'}</span>
        <ChevronDown className={cn('size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none', open && 'rotate-180')} strokeWidth={1.5} aria-hidden="true" />
      </button>

      {open && (
        <div className="absolute z-20 mt-1 w-full overflow-hidden rounded-lg border border-border bg-popover shadow-md">
          <div className="relative border-b border-border p-2">
            <Search className="pointer-events-none absolute left-5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />
            <input
              type="search"
              autoFocus
              autoComplete="off"
              spellCheck={false}
              name="organisation-search"
              aria-label="Search organisations"
              aria-controls={listId}
              value={text}
              onChange={(event) => { setText(event.target.value); setActive(0) }}
              placeholder="Type part of the name…"
              className="h-9 w-full rounded-md border border-input bg-transparent pl-8 pr-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-primary/50 focus-visible:ring-4 focus-visible:ring-primary/10 sm:h-8"
            />
          </div>

          <div id={listId} role="listbox" aria-label="Organisations" className="max-h-60 overflow-y-auto overscroll-contain p-1">
            {shown.map((choice, index) => (
              <button
                key={choice.id}
                type="button"
                role="option"
                aria-selected={choice.id === value}
                onMouseEnter={() => setActive(index)}
                onClick={() => choose(choice)}
                className={cn(
                  'flex min-h-9 w-full items-center justify-between gap-2 rounded-md px-3 py-1.5 text-left text-sm transition-colors',
                  index === active && 'bg-muted',
                  choice.id === value && 'font-medium',
                )}
              >
                <span className="min-w-0 truncate">{choice.name}</span>
                {choice.id === value && <Check className="size-4 shrink-0 text-primary" strokeWidth={1.5} aria-hidden="true" />}
              </button>
            ))}
            {shown.length === 0 && !searching && !failure && (
              <p className="px-3 py-4 text-center text-sm text-muted-foreground">{typed === '' ? 'No organisations yet. Add one under Support, then come back.' : 'No organisation has that in its name.'}</p>
            )}
            {searching && <p role="status" className="px-3 py-4 text-center text-sm text-muted-foreground">Searching…</p>}
            {failure && <p role="alert" className="px-3 py-4 text-center text-sm text-destructive">{failure} Type again to retry.</p>}
          </div>

          {capped && !searching && !failure && (
            <p className="border-t border-border px-3 py-1.5 text-xs text-muted-foreground">Showing the first {shown.length}. Type more of the name to narrow it down.</p>
          )}
        </div>
      )}
    </div>
  )
}
