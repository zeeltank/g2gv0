'use client'

/**
 * Choosing one thing from a list that can be long and grouped: an event, a step, a person, a department, a course.
 *
 * The list opens IN PLACE, under its button, not in a floating layer. A floating list inside a drawer fights the drawer's own focus trap and scroll lock (the wheel stops
 * working over it) and can be clipped by the drawer's scrolling body; in place it is part of the page, it works at a phone width, and it needs no special care. The care it
 * does need:
 *   - typing filters the list; the arrow keys move through it; Enter chooses; Escape closes the list and stops there, so it does not also close the drawer around it;
 *   - a choice that cannot be made stays in the list, says why under its name, and does nothing when it is pressed;
 *   - a list that is cut short ("40 of 1,204") says so and asks for a word to narrow it, and never draws more than it was given;
 *   - when the parent searches for the person (a long list, or one that lives on the server) it takes over the filtering: `onQuery` is told what was typed.
 *
 * `ChoicePanel` is the list on its own (an "Add a step" button uses it); `ChoicePicker` is a button that shows the chosen thing and opens a panel.
 */
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { Check, ChevronDown, Loader2 } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { CONTROL, NATIVE_COLOURS, type ControlProps } from './fields'

export interface ChoiceItem {
  id: string
  label: string
  /** A line under the label: what the choice is. */
  hint?: string
  group?: string
  /** The choice cannot be made. `reason` says why. */
  disabled?: boolean
  reason?: string
}

function matches(item: ChoiceItem, query: string): boolean {
  const q = query.trim().toLowerCase()

  return q === '' || item.label.toLowerCase().includes(q) || (item.hint?.toLowerCase().includes(q) ?? false) || (item.group?.toLowerCase().includes(q) ?? false)
}

/** The DOM id of an option, from the list's own id and the choice's. */
function domId(listId: string, id: string): string {
  return `${listId}-${id.replace(/[^a-zA-Z0-9_-]/g, '_')}`
}

function groupsOf(items: readonly ChoiceItem[]): Array<{ name: string; items: ChoiceItem[] }> {
  const groups = new Map<string, ChoiceItem[]>()
  for (const item of items) {
    const name = item.group ?? ''
    const list = groups.get(name)
    if (list) list.push(item)
    else groups.set(name, [item])
  }

  return [...groups.entries()].map(([name, list]) => ({ name, items: list }))
}

/**
 * The list and its search box. A press anywhere outside the element that CONTAINS the panel closes it, so the panel must sit in a wrapper that also holds the button that
 * opens it (otherwise pressing that button would count as "outside" and close the list a moment before the button opened it again).
 */
export function ChoicePanel({ items, selected, onChoose, onClose, searchLabel, emptyText = 'Nothing matches that.', total, onQuery, loading, failure, onRetry }: {
  items: readonly ChoiceItem[]
  selected?: string | null
  onChoose: (id: string) => void
  /** Why the list is closing: something was chosen, Escape was pressed, or the press was somewhere else. */
  onClose: (how: 'chose' | 'escape' | 'outside') => void
  searchLabel: string
  emptyText?: string
  /** How many there are in all, when `items` is only the first few of them. */
  total?: number
  /** The parent does the searching: it is told what was typed, and `items` is already what matches. */
  onQuery?: (query: string) => void
  loading?: boolean
  /** A sentence to show when the list could not be loaded. */
  failure?: string | null
  onRetry?: () => void
}) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const rootRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listId = useId()

  const visible = useMemo(() => (onQuery ? [...items] : items.filter((item) => matches(item, query))), [items, query, onQuery])
  const choosable = useMemo(() => visible.filter((item) => !item.disabled), [visible])
  const current = choosable[Math.min(active, Math.max(choosable.length - 1, 0))] ?? null
  const currentId = current?.id ?? null

  // The search box takes focus when the list opens.
  useEffect(() => { inputRef.current?.focus() }, [])

  // When the list closes, the word typed in it is forgotten, and the parent that was filtering by it is told, so the next opening starts with the whole list.
  const queryRef = useRef(onQuery)
  useEffect(() => { queryRef.current = onQuery })
  useEffect(() => () => { queryRef.current?.('') }, [])

  // Escape closes this list and stops there: the drawer around it must not see it. A listener on the window in the capture phase runs before the drawer's own. A press outside
  // the list closes it too.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      onClose('escape')
    }
    const onDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.parentElement?.contains(event.target as Node)) onClose('outside')
    }
    window.addEventListener('keydown', onKey, true)
    document.addEventListener('mousedown', onDown)

    return () => {
      window.removeEventListener('keydown', onKey, true)
      document.removeEventListener('mousedown', onDown)
    }
  }, [onClose])

  // The highlighted choice stays in view while the arrow keys move through a long list.
  useEffect(() => {
    if (currentId !== null) document.getElementById(domId(listId, currentId))?.scrollIntoView({ block: 'nearest' })
  }, [currentId, listId])

  const choose = (item: ChoiceItem) => {
    if (item.disabled) return
    onChoose(item.id)
    onClose('chose')
  }

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((i) => Math.max(0, Math.min(choosable.length - 1, i + (event.key === 'ArrowDown' ? 1 : -1))))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      if (current) choose(current)
    }
  }

  const groups = groupsOf(visible)
  const cutShort = total !== undefined && total > visible.length

  return (
    <div ref={rootRef} className="mt-1 space-y-2 rounded-lg border border-border bg-card p-2">
      <Input
        ref={inputRef}
        type="text"
        role="combobox"
        aria-expanded="true"
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={currentId !== null ? domId(listId, currentId) : undefined}
        aria-label={searchLabel}
        name="picker-search"
        autoComplete="off"
        spellCheck={false}
        placeholder="Type to search…"
        value={query}
        onChange={(event) => { setQuery(event.target.value); setActive(0); onQuery?.(event.target.value) }}
        onKeyDown={onKeyDown}
        className={cn(CONTROL, NATIVE_COLOURS)}
      />
      <div id={listId} role="listbox" aria-label={searchLabel} className="max-h-72 overflow-y-auto overscroll-contain">
        {loading && (
          <p role="status" className="flex items-center gap-2 px-2 py-3 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />Loading…
          </p>
        )}
        {!loading && failure && (
          <div className="space-y-2 px-2 py-3">
            <p className="text-sm text-foreground">{failure}</p>
            {onRetry && (
              <button type="button" onClick={onRetry} className="inline-flex min-h-10 items-center rounded-lg border border-input px-3 text-sm font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:min-h-8">
                Try again
              </button>
            )}
          </div>
        )}
        {!loading && !failure && groups.length === 0 && <p className="px-2 py-3 text-sm text-muted-foreground">{emptyText}</p>}
        {!failure && groups.map((group) => (
          <div key={group.name} role="group" aria-label={group.name === '' ? undefined : group.name} className="pb-1">
            {group.name !== '' && <p aria-hidden="true" className="px-2 pb-0.5 pt-2 text-xs font-medium text-muted-foreground">{group.name}</p>}
            {group.items.map((item) => (
              <button
                key={item.id}
                id={domId(listId, item.id)}
                type="button"
                role="option"
                tabIndex={-1}
                aria-selected={item.id === selected}
                aria-disabled={item.disabled ? true : undefined}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(item)}
                onMouseMove={() => { const i = choosable.findIndex((c) => c.id === item.id); if (i >= 0 && i !== active) setActive(i) }}
                className={cn(
                  'flex min-h-10 w-full touch-manipulation items-start gap-2 rounded-md px-2 py-1.5 text-left transition-colors sm:min-h-8',
                  current?.id === item.id && 'bg-muted',
                  item.disabled ? 'cursor-not-allowed' : 'cursor-pointer',
                )}
              >
                <span className="min-w-0 flex-1">
                  <span className={cn('block break-words text-sm', item.disabled ? 'text-muted-foreground' : 'text-foreground')}>{item.label}</span>
                  {item.hint && <span className="block break-words text-xs text-muted-foreground">{item.hint}</span>}
                  {item.disabled && item.reason && <span className="block break-words text-xs text-foreground">{item.reason}</span>}
                </span>
                {item.id === selected && <Check className="mt-0.5 size-4 flex-none text-foreground" aria-hidden="true" />}
              </button>
            ))}
          </div>
        ))}
      </div>
      {cutShort && !failure && (
        <p className="px-2 pb-1 text-xs text-muted-foreground">
          Showing {visible.length} of {new Intl.NumberFormat('en').format(total)}. Type a name to narrow the list.
        </p>
      )}
    </div>
  )
}

/**
 * A button that shows what is chosen, and opens the list under itself. `valueLabel` is what to show for a choice that is not in `items` (a person whose list has not arrived,
 * a course by its number), so a chosen thing is never shown as "nothing chosen".
 */
export function ChoicePicker({ control, value, valueLabel, placeholder, disabled, onOpenChange, ...panel }: {
  control: ControlProps & { 'aria-labelledby'?: string }
  value: string | null
  valueLabel?: ReactNode
  placeholder: string
  disabled?: boolean
  onOpenChange?: (open: boolean) => void
} & Omit<React.ComponentProps<typeof ChoicePanel>, 'selected' | 'onClose'>) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const chosen = panel.items.find((item) => item.id === value)
  // `aria-required` is not an attribute a button may carry (a real accessibility scan calls it critical); the star in the label says the choice is needed.
  const { 'aria-required': _notForAButton, ...buttonControl } = control

  const setOpenTo = (next: boolean) => {
    setOpen(next)
    onOpenChange?.(next)
  }

  return (
    <div className="min-w-0">
      <button
        ref={triggerRef}
        type="button"
        {...buttonControl}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpenTo(!open)}
        className={cn(
          'flex w-full touch-manipulation items-center gap-2 rounded-lg border border-input px-3 py-1.5 text-left outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-60 aria-invalid:border-destructive',
          CONTROL,
          NATIVE_COLOURS,
          chosen || valueLabel ? 'text-foreground' : 'text-muted-foreground',
        )}
      >
        <span className="min-w-0 flex-1 break-words">{chosen ? chosen.label : (valueLabel ?? placeholder)}</span>
        <ChevronDown className="size-4 flex-none text-muted-foreground" aria-hidden="true" />
      </button>
      {open && (
        <ChoicePanel
          {...panel}
          selected={value}
          onClose={(how) => {
            setOpenTo(false)
            // After a choice, or Escape, the keyboard goes back to the button that opened the list; after a press somewhere else it stays where that press is going.
            if (how !== 'outside') triggerRef.current?.focus()
          }}
        />
      )}
    </div>
  )
}
