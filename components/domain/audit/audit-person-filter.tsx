'use client'

import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { getLaravelContext } from '@/lib/laravel-context'
import { useDebounced } from '@/lib/audit/use-debounced'
import { employeeDirectoryService, type DirectoryEmployee } from '@/services/organization/employee-directory'
import type { AuditPerson } from '@/services/audit'

interface Suggestion extends AuditPerson {
  hint: string | null
}

interface Lookup {
  query: string
  people: Suggestion[]
  failed: boolean
}

const MAX_SUGGESTIONS = 8

function toSuggestion(employee: DirectoryEmployee): Suggestion | null {
  const name =
    employee.full_name?.trim() ||
    [employee.first_name, employee.last_name].filter((part) => part && part.trim()).join(' ').trim() ||
    employee.email?.trim() ||
    ''

  return employee.id > 0 && name ? { id: employee.id, name, hint: employee.department_name ?? employee.jobrole ?? null } : null
}

/**
 * The person filter: type two letters of a name, pick one, and the log shows what that person did and what was done about them (the server matches the actor and the
 * person the entry is about).
 *
 * The names come from the Employee Directory's read endpoint, which needs only a token, because the Audit API has no people search of its own. A person the directory
 * will not show the viewer simply does not come up; the Search box still finds a name written in a sentence. When the directory cannot be reached the box says so and
 * the rest of the filters keep working.
 *
 * It is a combobox: arrow keys move through the suggestions, Enter picks one, Escape closes the list. A chosen person replaces the text box with their name and a
 * button that removes them, and focus goes back to the text box when it is removed.
 */
export function AuditPersonFilter({
  id,
  value,
  onChange,
}: {
  id: string
  value: AuditPerson | null
  onChange: (person: AuditPerson | null) => void
}) {
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [lookup, setLookup] = useState<Lookup | null>(null)
  const wrapper = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const refocus = useRef(false)

  const query = text.trim()
  const settled = useDebounced(query, 250)
  const listId = `${id}-list`

  useEffect(() => {
    if (settled.length < 2) return

    let cancelled = false

    // The context is read here, inside the effect, so this effect does not depend on a value that is a new object on every render.
    employeeDirectoryService
      .list(getLaravelContext(), { q: settled })
      .then((response) => {
        if (cancelled) return

        const people = (Array.isArray(response.data) ? response.data : [])
          .map(toSuggestion)
          .filter((person): person is Suggestion => person !== null)
          .slice(0, MAX_SUGGESTIONS)

        setLookup({ query: settled, people, failed: false })
      })
      .catch(() => {
        if (!cancelled) setLookup({ query: settled, people: [], failed: true })
      })

    return () => {
      cancelled = true
    }
  }, [settled])

  // Put the cursor back in the text box after the chosen person is removed, once the box exists again.
  useEffect(() => {
    if (value === null && refocus.current) {
      refocus.current = false
      input.current?.focus()
    }
  }, [value])

  useEffect(() => {
    if (!open) return

    const onDown = (event: MouseEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false)
    }

    document.addEventListener('mousedown', onDown)

    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  if (value) {
    return (
      <div className="flex h-8 items-center justify-between gap-2 rounded-lg border border-input px-3 text-sm text-foreground">
        <span className="truncate">{value.name}</span>
        <button
          type="button"
          aria-label={`Remove person filter: ${value.name}`}
          onClick={() => {
            refocus.current = true
            onChange(null)
          }}
          className="rounded-sm text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>
    )
  }

  const answered = lookup !== null && lookup.query === settled && settled === query && query.length >= 2
  const people = answered ? lookup.people : []

  const choose = (person: Suggestion) => {
    onChange({ id: person.id, name: person.name })
    setText('')
    setOpen(false)
    setActive(0)
  }

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      if (open) {
        event.preventDefault()
        setOpen(false)
      }
      return
    }

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (people.length === 0) return
      event.preventDefault()
      setOpen(true)
      setActive((current) => (event.key === 'ArrowDown' ? (current + 1) % people.length : (current - 1 + people.length) % people.length))
      return
    }

    if (event.key === 'Enter' && open && people[active]) {
      event.preventDefault()
      choose(people[active])
    }
  }

  let message: string | null = null

  if (open) {
    if (query.length < 2) message = 'Type two or more letters of a name'
    else if (!answered) message = 'Searching'
    else if (lookup?.failed) message = 'People could not be loaded. Use Search to find a name in the entries.'
    else if (people.length === 0) message = 'Nobody matches that'
  }

  return (
    <div ref={wrapper} className="relative">
      <input
        ref={input}
        id={id}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && people[active] ? `${id}-option-${people[active].id}` : undefined}
        autoComplete="off"
        placeholder="Anyone"
        value={text}
        onChange={(event) => {
          setText(event.target.value)
          setActive(0)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        className="flex h-8 w-full rounded-lg border border-input bg-transparent px-3 py-1 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/20"
      />

      {open && (
        <div className="absolute z-30 mt-1 w-full rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-md">
          {message && (
            <p role="status" className="px-3 py-2 text-xs text-muted-foreground">
              {message}
            </p>
          )}
          <ul id={listId} role="listbox" aria-label="People" className="max-h-60 overflow-y-auto">
            {people.map((person, index) => (
              <li
                key={person.id}
                id={`${id}-option-${person.id}`}
                role="option"
                aria-selected={index === active}
                // mousedown, not click: the text box would lose focus first and close the list before the click landed.
                onMouseDown={(event) => {
                  event.preventDefault()
                  choose(person)
                }}
                onMouseEnter={() => setActive(index)}
                className={cn(
                  'flex cursor-pointer flex-col rounded-md px-3 py-2 text-sm text-foreground',
                  index === active && 'bg-accent text-accent-foreground',
                )}
              >
                <span>{person.name}</span>
                {person.hint && <span className="text-xs text-muted-foreground">{person.hint}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
