'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { Building2, Check, ChevronDown, LayoutDashboard } from 'lucide-react'
import { cn } from '@/lib/utils'
import { readLaravelSession } from '@/lib/laravel-session'
import { useAuth } from '@/hooks/use-auth'
import { useGroupMe } from '@/hooks/use-group-me'
import { Spinner } from '@/components/ui/spinner'
import { describeGroupError, groupService, type GroupInstitute } from '@/services/group'

/**
 * THE INSTITUTE DROPDOWN - for a group admin, and for nobody else.
 *
 * A group admin signs in once to a PARENT institute and can enter any of its
 * BRANCHES from here, without a second password, and come back. The server issues
 * the branch's token; `applySwitchedSession` stores it and reloads (see
 * components/auth/gtg-auth.tsx).
 *
 * At the top of the popover is a "Group overview" LINK to `/group` - every institute side by
 * side. It is a link and sits outside the list on purpose: opening a page is not entering an
 * institute, and nothing about choosing it can start a switch.
 *
 * ── IT RENDERS NOTHING UNTIL THE SERVER SAYS THE PERSON IS A GROUP ADMIN ───────
 *
 * Not a disabled control, not an empty shell: ordinary users never see that the
 * feature exists, and a failed `/group/me` leaves it hidden rather than breaking
 * the header (see `useGroupMe`). That is presentation only - every switch is
 * authorised again on the server.
 *
 * ── A BRANCH WHOSE TERM HAS ENDED IS SHOWN, AND CANNOT BE PICKED ───────────────
 *
 * Entering it would be refused with "Academic Term Date Expired". The server says
 * so up front (`term_open: false`), so the row is greyed out with the reason
 * instead of letting somebody click, wait, and read an error.
 *
 * The popover follows `gtg-user-menu.tsx`: `role="dialog"` (it never implemented
 * arrow-key navigation, so it does not claim to be a menu), click-outside and
 * Escape close it, and Escape puts focus back on the trigger.
 */
export function TenantSwitcher() {
  const { applySwitchedSession } = useAuth()
  const { me, context } = useGroupMe()
  const isGroupAdmin = me?.is_group_admin === true

  const [open, setOpen] = useState(false)
  /** The institute being entered; kept set after success, because the page is about to reload. */
  const [pendingId, setPendingId] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  const busy = pendingId !== null

  // Only asked for once the list is opened, and only of a group admin: everybody
  // else gets a 404 from it.
  const institutesQuery = useQuery({
    queryKey: ['group-institutes', context.token, context.subInstituteId],
    queryFn: () => groupService.institutes(),
    enabled: isGroupAdmin && open,
    staleTime: 60_000,
    retry: false,
  })

  useEffect(() => {
    if (!open) return

    function onClick(event: MouseEvent) {
      if (busy) return
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false)
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape' || busy) return
      setOpen(false)
      triggerRef.current?.focus()
    }

    document.addEventListener('mousedown', onClick)
    document.addEventListener('keydown', onKeyDown)

    return () => {
      document.removeEventListener('mousedown', onClick)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open, busy])

  // Into the panel, not just opening it - the same reason the account menu does. Once, on
  // opening: the "Group overview" link is already there, so the list arriving later must not
  // pull focus back from wherever the person has moved to.
  useEffect(() => {
    if (!open) return

    panelRef.current?.querySelector<HTMLElement>('a[href], button:not(:disabled)')?.focus()
  }, [open])

  if (!isGroupAdmin) return null

  const currentName = readLaravelSession()?.org_name?.trim() || 'Institute'
  const parent = institutesQuery.data?.parent ?? null
  const branches = institutesQuery.data?.institutes ?? []
  const rows = parent ? [parent, ...branches] : branches

  async function choose(target: GroupInstitute) {
    if (busy) return

    if (target.is_current) {
      setOpen(false)
      return
    }

    setError(null)
    setPendingId(target.id)

    try {
      // The parent is only ever "not current" while inside a branch, so picking it IS coming back.
      const response = target.is_parent
        ? await groupService.returnToGroup()
        : await groupService.switchTo(target.id)

      // Stores the new session and reloads; nothing after this line is expected to matter.
      applySwitchedSession(response)
    } catch (caught) {
      setError(describeGroupError(caught))
      setPendingId(null)
    }
  }

  return (
    <div className="relative" ref={ref}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          setError(null)
          setOpen((value) => !value)
        }}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Switch institute. Current: ${currentName}`}
        className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors duration-200 outline-none hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Building2 className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="hidden max-w-[10rem] truncate font-medium text-foreground md:inline">
          {currentName}
        </span>
        <ChevronDown
          className={cn('size-4 shrink-0 text-muted-foreground transition-transform duration-200', open && 'rotate-180')}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          ref={panelRef}
          role="dialog"
          aria-modal="false"
          aria-label="Switch institute"
          aria-busy={busy}
          className="absolute right-0 z-50 mt-2 flex w-72 max-h-[85vh] max-w-[calc(100vw-1.5rem)] flex-col overflow-hidden rounded-lg border border-border bg-popover text-popover-foreground shadow-lg"
        >
          <div className="shrink-0 border-b border-border px-3 py-2.5">
            <p className="text-sm font-semibold text-foreground">Switch institute</p>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-1 sm:p-2">
            {/* A page to open, not an institute to enter: a link, outside the list, so choosing it can never start a switch. */}
            <Link
              href="/group"
              onClick={() => setOpen(false)}
              className="mb-1 flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium text-foreground transition-colors duration-200 outline-none hover:bg-secondary hover:text-secondary-foreground focus-visible:bg-secondary"
            >
              <LayoutDashboard className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              Group overview
            </Link>

            {institutesQuery.isPending && (
              <p className="px-3 py-2 text-sm text-muted-foreground">Loading institutes…</p>
            )}

            {institutesQuery.isError && (
              <p role="alert" className="px-3 py-2 text-sm text-destructive">
                {describeGroupError(institutesQuery.error, 'Could not load your institutes.')}
              </p>
            )}

            {institutesQuery.isSuccess && (
              <ul className="space-y-1">
                {rows.map((row) => {
                  const closed = !row.term_open && !row.is_current
                  const pending = pendingId === row.id

                  return (
                    <li key={row.id} title={closed ? 'Academic term has ended' : undefined}>
                      <button
                        type="button"
                        onClick={() => void choose(row)}
                        disabled={closed || (busy && !pending)}
                        aria-current={row.is_current ? 'true' : undefined}
                        className={cn(
                          'flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm transition-colors duration-200 outline-none hover:bg-secondary hover:text-secondary-foreground focus-visible:bg-secondary disabled:pointer-events-none disabled:opacity-50',
                          row.is_current && 'bg-secondary/60',
                        )}
                      >
                        <Building2 className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="truncate font-medium text-foreground">{row.name}</span>
                          <span className="truncate text-xs text-muted-foreground">
                            {row.is_parent ? 'Group HQ' : row.short_code}
                          </span>
                        </span>
                        {pending && <Spinner size="sm" aria-label="Switching" />}
                        {!pending && row.is_current && (
                          <Check className="size-4 shrink-0 text-primary" aria-label="Current institute" />
                        )}
                        {closed && <span className="shrink-0 text-xs text-muted-foreground">Term ended</span>}
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}

            {institutesQuery.isSuccess && branches.length === 0 && (
              <p className="px-3 py-2 text-sm text-muted-foreground">This group has no branches yet.</p>
            )}

            {error && (
              <p role="alert" className="mx-1 mt-2 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {error}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
