'use client'

import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Check, ChevronDown, Loader2, Search, X } from 'lucide-react'
import { filterByQuery } from '@/lib/location-api'
import { fieldWantsDropUp } from '@/lib/geo/drop-up'

export interface GeoComboOption {
  value: string
  label: string
  /** Small text after the label (a code). */
  hint?: string | null
}

/**
 * A searchable single-choice list (the ARIA "select-only combobox with a listbox") for the place pickers of forms and of Generate Signals:
 *  - a button shows the choice; opening it focuses a search box and lists the options;
 *  - Up / Down / Home / End move, Enter chooses, Escape closes and returns to the button, Tab leaves;
 *  - nothing in it can submit a form: every control is `type="button"` and Enter is handled here;
 *  - with `onQuery` the options come from the server for what was typed (cities: a state has hundreds), without it they are filtered here (states);
 *  - `pinned` is one more choice that is always listed last whatever was typed ("Other / not in the list"), so a place the data does not hold can still be entered;
 *  - `disabledNote` is said under a list that is switched off, and read by a screen reader with it: a dimmed box with no reason is a dead end.
 * The listing is drawn in place (not in a portal), so it works inside a dialog's scrolling body and inside the Region popover of Generate Signals.
 */
export function GeoCombobox({
  id,
  label,
  options,
  value,
  onSelect,
  onQuery,
  pinned = null,
  loading = false,
  error = null,
  note = null,
  disabledNote = null,
  emptyText,
  placeholder,
  searchPlaceholder = 'Search…',
  disabled = false,
  clearable = false,
}: {
  id: string
  label: string
  options: GeoComboOption[]
  /** The current choice. It may be a place that is not in `options` (an older record's): it is shown as it is. */
  value: GeoComboOption | null
  onSelect: (option: GeoComboOption | null) => void
  /** Server-side search: called (by the caller, who debounces) with what was typed. When given, `options` is shown as it is. */
  onQuery?: (query: string) => void
  pinned?: GeoComboOption | null
  loading?: boolean
  error?: string | null
  /** A line under the list, e.g. "Showing the first 50 of 309. Type to narrow". */
  note?: string | null
  disabledNote?: string | null
  emptyText: string
  placeholder: string
  searchPlaceholder?: string
  disabled?: boolean
  clearable?: boolean
}) {
  const uid = useId()
  const listId = `${uid}-list`
  const noteId = `${id}-note`
  const [openState, setOpen] = useState(false)
  // Opens above the field when the screen has no room below it (a field low on the page must not push its list off the screen).
  const [dropUp, setDropUp] = useState(false)
  // A list that is switched off while open is closed with it (derived, not set in an effect).
  const open = openState && !disabled
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const root = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)

  const shown = useMemo(() => {
    const found = onQuery ? options : filterByQuery(options, query, (o) => o.label, (o) => o.hint)
    return pinned ? [...found, pinned] : found
  }, [options, query, onQuery, pinned])

  const openList = () => {
    setDropUp(fieldWantsDropUp(trigger.current))
    setOpen(true)
  }

  const close = useCallback((refocus: boolean) => {
    setOpen(false)
    setQuery('')
    if (onQuery) onQuery('')
    if (refocus) trigger.current?.focus()
  }, [onQuery])

  // Clicking anywhere else closes it.
  useEffect(() => {
    if (!open) return
    const outside = (event: MouseEvent) => {
      if (root.current && !root.current.contains(event.target as Node)) close(false)
    }
    document.addEventListener('mousedown', outside)
    return () => document.removeEventListener('mousedown', outside)
  }, [open, close])

  useEffect(() => {
    if (open) search.current?.focus()
  }, [open])

  // The highlighted option is always inside the list (a shorter list clamps it), and kept in view.
  const activeIndex = Math.min(active, Math.max(0, shown.length - 1))
  useEffect(() => {
    if (!open) return
    document.getElementById(`${listId}-${activeIndex}`)?.scrollIntoView?.({ block: 'nearest' })
  }, [activeIndex, open, listId])

  const choose = (option: GeoComboOption) => {
    onSelect(option)
    close(true)
  }

  const onSearchKey = (event: KeyboardEvent<HTMLInputElement>) => {
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault()
        setActive(Math.min(shown.length - 1, activeIndex + 1))
        break
      case 'ArrowUp':
        event.preventDefault()
        setActive(Math.max(0, activeIndex - 1))
        break
      case 'Home':
        event.preventDefault()
        setActive(0)
        break
      case 'End':
        event.preventDefault()
        setActive(Math.max(0, shown.length - 1))
        break
      case 'Enter':
        event.preventDefault()   // never submits a surrounding form
        if (shown[activeIndex]) choose(shown[activeIndex])
        break
      case 'Escape':
        event.preventDefault()
        event.stopPropagation()   // closes this list, not the dialog or popover around it
        close(true)
        break
      case 'Tab':
        close(false)
        break
    }
  }

  const onTriggerKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (!open && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault()
      openList()
    }
  }

  const describedBy = [disabled && disabledNote ? noteId : null, error ? `${id}-error` : null].filter(Boolean).join(' ') || undefined

  return (
    <div ref={root} className="relative min-w-0 space-y-1.5">
      <div className="flex items-center justify-between">
        <label htmlFor={id} className="text-xs font-medium text-foreground">{label}</label>
        {clearable && value && !disabled && (
          <button
            type="button"
            aria-label={`Clear ${label}`}
            onClick={() => onSelect(null)}
            className="rounded p-0.5 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            <X className="size-3" aria-hidden />
          </button>
        )}
      </div>

      <button
        ref={trigger}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-describedby={describedBy}
        aria-invalid={error ? true : undefined}
        aria-busy={loading || undefined}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={onTriggerKey}
        className="flex h-9 w-full min-w-0 items-center gap-2 rounded-md border border-input bg-background px-2.5 text-left text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
      >
        {value ? <span className="truncate">{value.label}</span> : <span className="truncate text-muted-foreground">{placeholder}</span>}
        {loading ? <Loader2 className="ml-auto size-3.5 shrink-0 animate-spin text-muted-foreground" aria-hidden /> : <ChevronDown className="ml-auto size-3.5 shrink-0 text-muted-foreground" aria-hidden />}
      </button>

      {disabled && disabledNote && <p id={noteId} className="text-[11px] text-muted-foreground">{disabledNote}</p>}
      {error && <p id={`${id}-error`} role="alert" className="text-[11px] text-foreground">{error}</p>}

      {open && (
        <div className={`absolute left-0 right-0 z-50 overflow-hidden rounded-lg border border-border bg-popover text-popover-foreground shadow-lg ${dropUp ? 'bottom-full mb-1' : 'mt-1'}`} data-drop={dropUp ? 'up' : 'down'}>
          <div className="relative border-b border-border/60 p-1.5">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-3 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <input
              ref={search}
              type="text"
              role="searchbox"
              aria-label={`Search ${label}`}
              aria-controls={listId}
              aria-activedescendant={shown.length > 0 ? `${listId}-${activeIndex}` : undefined}
              autoComplete="off"
              placeholder={searchPlaceholder}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value)
                setActive(0)
                onQuery?.(event.target.value)
              }}
              onKeyDown={onSearchKey}
              className="h-7 w-full rounded-md border border-input bg-background pl-6 pr-2 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            />
          </div>
          <ul id={listId} role="listbox" aria-label={label} className="max-h-56 overflow-y-auto py-1">
            {loading && options.length === 0 && (
              <li role="presentation" className="flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" aria-hidden /> Loading…
              </li>
            )}
            {!loading && options.length === 0 && (
              <li role="presentation" className="px-3 py-2 text-xs text-muted-foreground">{emptyText}</li>
            )}
            {shown.map((option, index) => {
              const selected = value?.value === option.value
              return (
                <li
                  key={option.value}
                  id={`${listId}-${index}`}
                  role="option"
                  aria-selected={selected}
                  onMouseDown={(event) => event.preventDefault()}   // keep focus in the search box
                  onClick={() => choose(option)}
                  onMouseEnter={() => setActive(index)}
                  className={`flex cursor-pointer items-center gap-2 px-3 py-1.5 text-xs ${index === activeIndex ? 'bg-accent text-accent-foreground' : ''}`}
                >
                  <span className="truncate">{option.label}</span>
                  {option.hint && <span className="ml-auto shrink-0 text-[10px] text-muted-foreground">{option.hint}</span>}
                  {selected && <Check className="ml-auto size-3.5 shrink-0 text-foreground" aria-hidden />}
                </li>
              )
            })}
          </ul>
          {note && <p className="border-t border-border/60 px-3 py-1.5 text-[11px] text-muted-foreground">{note}</p>}
        </div>
      )}
    </div>
  )
}
