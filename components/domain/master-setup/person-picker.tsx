'use client'

/**
 * Master setup: a box that finds a person by name.
 *
 * A combobox in the standard pattern: a text box, a list under it, the arrow keys to move, Enter to choose, Escape to close. People are shown by name and department, never by a
 * number. "A typical person" is the first choice when `allowTypical` is set (the preview's default). The search asks the server a moment after the last key (hooks/use-master-setup.ts)
 * and the question that is still out when the next key is pressed is withdrawn.
 */

import { useId, useRef, useState, type KeyboardEvent } from 'react'
import { ChevronDown } from 'lucide-react'
import { usePeopleSearch, type MasterSetupClient } from '@/hooks/use-master-setup'
import type { PersonHit } from '@/types/master-setup'
import { cn } from '@/lib/utils'
import { COPY } from './copy'

export function PersonPicker({ client, label, person, onPick, allowTypical = false, className }: {
  client: MasterSetupClient
  label: string
  person: PersonHit | null
  onPick: (person: PersonHit | null) => void
  /** Offer "A typical person" as the first choice. */
  allowTypical?: boolean
  className?: string
}) {
  const base = useId()
  const listId = `${base}-list`
  const box = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const search = usePeopleSearch(client, query, open)

  const hits = search.value ?? []
  const options: Array<PersonHit | null> = allowTypical ? [null, ...hits] : hits
  const shown = person ? COPY.personOption(person.name, person.department) : allowTypical ? COPY.typicalPerson : ''
  const current = Math.min(active, Math.max(0, options.length - 1))

  const close = () => {
    setOpen(false)
    setQuery('')
    setActive(0)
  }

  const choose = (index: number) => {
    const picked = options[index]
    if (picked === undefined) return
    onPick(picked)
    close()
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      if (!open) setOpen(true)
      else setActive((value) => Math.min(options.length - 1, value + 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((value) => Math.max(0, value - 1))
    } else if (event.key === 'Enter' && open) {
      event.preventDefault()
      choose(current)
    } else if (event.key === 'Escape' && open) {
      event.preventDefault()
      event.stopPropagation()
      close()
    }
  }

  return (
    <div
      ref={box}
      className={cn('relative min-w-0', className)}
      onBlur={(event) => {
        if (!box.current?.contains(event.relatedTarget as Node | null)) close()
      }}
    >
      <input
        type="text"
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && options.length > 0 ? `${base}-opt-${current}` : undefined}
        autoComplete="off"
        className="h-10 w-full rounded-lg border border-input bg-transparent pl-3 pr-9 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-primary/50 focus-visible:ring-4 focus-visible:ring-primary/10 sm:h-8"
        placeholder={open ? COPY.personPlaceholder : undefined}
        value={open ? query : shown}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onChange={(event) => {
          setOpen(true)
          setQuery(event.target.value)
          setActive(0)
        }}
        onKeyDown={onKeyDown}
      />
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />

      {open && (
        <ul id={listId} role="listbox" aria-label={label} className="absolute z-20 mt-1 max-h-60 w-full overflow-auto rounded-lg border border-border bg-popover py-1 text-sm text-popover-foreground shadow-sm">
          {options.map((option, index) => (
            <li
              key={option === null ? 'typical' : option.id}
              id={`${base}-opt-${index}`}
              role="option"
              aria-selected={option === null ? person === null : person?.id === option.id}
              className={cn('flex min-h-10 cursor-pointer items-center px-3 sm:min-h-8', index === current && 'bg-muted')}
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setActive(index)}
              onClick={() => choose(index)}
            >
              {option === null ? COPY.typicalPerson : COPY.personOption(option.name, option.department)}
            </li>
          ))}
          {search.phase === 'loading' && search.value === null && (
            <li role="presentation" className="px-3 py-2 text-muted-foreground">{COPY.personSearching}</li>
          )}
          {search.phase === 'error' && <li role="presentation" className="px-3 py-2 text-muted-foreground">{COPY.personFailed}</li>}
          {search.phase === 'ready' && hits.length === 0 && query.trim() !== '' && (
            <li role="presentation" className="px-3 py-2 text-muted-foreground">{COPY.personNone}</li>
          )}
        </ul>
      )}
    </div>
  )
}
