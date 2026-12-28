'use client'

import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'

import { SearchInput } from '@/components/ui/search-input'
import { cn } from '@/lib/utils'
import type { AssessmentJobRoleApi } from '@/types/recruitment'
import { competenciesMappedWords, groupRoles } from './assessment-format'

/**
 * THE JOB ROLE OF AN EXAM TEMPLATE: THE ORGANISATION'S OWN LIBRARY, SEARCHABLE, GROUPED BY DEPARTMENT (Talent round 2, 25 Dec 2026).
 *
 * Each option says what an exam for that role can stand on - "5 competencies mapped" or "No competencies mapped" - so HR sees it BEFORE choosing, not after a refusal. A role that already has
 * a template is shown with that said and cannot be chosen (one template per role). The list is never silently cut: when more roles match than are drawn, the footer says how many.
 *
 * `onOpenChange` tells the dialog around it when the list is open, so that Escape closes the list and not the whole dialog (a Radix dialog closes on Escape before a child sees it).
 * Keyboard: Down and Up move, Enter chooses, Escape closes and gives focus back to the button.
 */
/**
 * A role that already has a template cannot be chosen again ON A SERVER WITH ONE TEMPLATE PER ROLE (it sends no `tests`). A server with round-wise tests counts them: the role stays choosable
 * (a plan has several tests) and says "2 tests set up".
 */
function isTaken(role: AssessmentJobRoleApi): boolean {
  return role.tests === undefined && Boolean(role.has_template)
}

export function testsSetUp(count: number): string {
  return count === 1 ? '1 test set up' : `${count} tests set up`
}

export function AssessmentRolePicker({
  roles,
  value,
  onChange,
  disabled = false,
  placeholder = 'Search your job roles',
  onOpenChange,
  'aria-label': ariaLabel = 'Job role',
}: {
  roles: AssessmentJobRoleApi[]
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  placeholder?: string
  onOpenChange?: (open: boolean) => void
  'aria-label'?: string
}) {
  const [open, setOpenState] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const listId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const setOpen = (next: boolean) => {
    setOpenState(next)
    onOpenChange?.(next)
  }

  const selected = roles.find((role) => String(role.id) === value) ?? null
  const { groups, matched, shown } = useMemo(() => groupRoles(roles, query), [roles, query])
  const flat = useMemo(() => groups.flatMap((group) => group.roles), [groups])

  // Close on a click outside, like the other pickers of the product.
  useEffect(() => {
    if (!open) return
    const onDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpenState(false)
        onOpenChange?.(false)
      }
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open, onOpenChange])

  const choose = (role: AssessmentJobRoleApi) => {
    if (isTaken(role)) return
    onChange(String(role.id))
    setOpen(false)
    setQuery('')
    triggerRef.current?.focus()
  }

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.stopPropagation()
      setOpen(false)
      triggerRef.current?.focus()
      return
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const next = Math.max(0, Math.min(flat.length - 1, active + (event.key === 'ArrowDown' ? 1 : -1)))
      setActive(next)
      listRef.current?.querySelectorAll('[role="option"]')[next]?.scrollIntoView?.({ block: 'nearest' })
      return
    }
    if (event.key === 'Enter' && flat[active]) {
      event.preventDefault()
      choose(flat[active])
    }
  }

  let index = -1

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-haspopup="listbox"
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => setOpen(!open)}
        onKeyDown={(event) => {
          if (!open && (event.key === 'ArrowDown' || event.key === 'Enter')) {
            event.preventDefault()
            setOpen(true)
          }
        }}
        className={cn(
          'flex h-9 w-full items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 text-left text-sm',
          'focus:outline-none focus:ring-2 focus:ring-ring/40',
          disabled && 'cursor-not-allowed opacity-50',
        )}
      >
        <span className={cn('truncate', !selected && 'text-muted-foreground')}>
          {selected ? selected.jobrole : value ? `Role ${value}` : placeholder}
        </span>
        <ChevronDown className={cn('size-4 shrink-0 text-muted-foreground transition', open && 'rotate-180')} aria-hidden="true" />
      </button>

      {open && (
        <div className="absolute z-50 mt-1 w-full overflow-hidden rounded-xl border border-border bg-popover shadow-xl" onKeyDown={onKeyDown}>
          <div className="border-b border-border/60 p-2">
            <SearchInput
              autoFocus
              aria-label="Search job roles by name or department"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value)
                setActive(0)
              }}
              placeholder="Type a role or a department"
              className="w-full"
            />
          </div>

          <div ref={listRef} id={listId} role="listbox" aria-label={ariaLabel} className="max-h-64 overflow-y-auto p-1">
            {groups.length === 0 ? (
              <p className="px-3 py-6 text-center text-xs text-muted-foreground">
                {roles.length === 0 ? 'Your organisation has no job roles yet.' : 'No job role matches.'}
              </p>
            ) : (
              groups.map((group) => (
                <div key={group.department} role="group" aria-label={group.department}>
                  <div className="px-3 pb-1 pt-2 text-xs font-medium text-muted-foreground">{group.department}</div>
                  {group.roles.map((role) => {
                    index += 1
                    const position = index
                    const words = competenciesMappedWords(role.competency_count)

                    return (
                      <button
                        key={role.id}
                        type="button"
                        role="option"
                        aria-selected={String(role.id) === value}
                        aria-disabled={isTaken(role) ? true : undefined}
                        onMouseEnter={() => setActive(position)}
                        onClick={() => choose(role)}
                        className={cn(
                          'flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm',
                          position === active && 'bg-muted',
                          String(role.id) === value && 'text-primary',
                          isTaken(role) && 'cursor-not-allowed text-muted-foreground',
                        )}
                      >
                        <span className="min-w-0">
                          <span className="block truncate">{role.jobrole}</span>
                          {isTaken(role) && <span className="block truncate text-xs text-muted-foreground">Already has a template. Edit that one.</span>}
                          {!isTaken(role) && (role.tests ?? 0) > 0 && <span className="block truncate text-xs text-muted-foreground">{testsSetUp(role.tests ?? 0)}</span>}
                        </span>
                        <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                          {words}
                          {String(role.id) === value && <Check className="size-4 text-primary" aria-hidden="true" />}
                        </span>
                      </button>
                    )
                  })}
                </div>
              ))
            )}
          </div>

          {roles.length > 0 && (
            <div className="border-t border-border/60 px-3 py-1.5 text-xs text-muted-foreground">
              {shown < matched ? `Showing ${shown} of ${matched} matching roles. Type to narrow the list.` : `${matched} of ${roles.length} roles`}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
