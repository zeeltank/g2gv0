'use client'

/**
 * CRITICAL ROLES: which job roles matter most for succession (D5, finish run of 24 Dec 2026).
 *
 * HR marks a role critical, or takes the mark away; the "Add successor" list then offers only the marked roles (the screen reads `critical_jobroles` of the filters, see
 * mobility-center.tsx). This dialog lists EVERY role of the organisation (`filters.jobroles`) with one switch each. A switch is on when at least one role is marked and this one is among
 * the marked roles (`critical_roles_flagged` and `critical_jobroles`); while nothing is marked every switch is off, and "Add successor" offers every role.
 *
 * Flipping a switch calls PUT /mobility/jobroles/{id}/critical and then asks the screen to read the filters again. The server's own sentence is shown when it refuses (a role that is
 * gone, a host that has not been updated yet). Only the people who may write get working switches; the others (an executive, an auditor) read the same list.
 *
 * Opened from a button of the page, not from a trigger, so the caller gives focus back to that button through hooks/use-return-focus.ts (`onCloseAutoFocus`).
 */

import * as React from 'react'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Switch } from '@/components/ui/switch'
import { mobilityService, type MobilityFilterOptions } from '@/services/talent/mobility'

/** The ids of the roles that are marked critical, as the filters answer states them. Nothing is marked until the server says so. */
export function markedRoleIds(filters: MobilityFilterOptions | null | undefined): Set<string> {
  if (!filters || filters.critical_roles_flagged !== true) return new Set()
  return new Set((filters.critical_jobroles ?? []).map((role) => String(role.value)))
}

/** The sentence over the list: what marking does, in the words of what the person will see. */
export function criticalRolesIntro(flagged: boolean): string {
  return flagged
    ? 'Only the roles marked critical are offered when you add a successor. Take every mark away to offer all roles again.'
    : 'No role is marked critical yet, so every role is offered when you add a successor. Mark a role and only the marked roles are offered.'
}

export function CriticalRolesDialog({
  open,
  onOpenChange,
  onCloseAutoFocus,
  filters,
  canEdit,
  onChanged,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCloseAutoFocus: (event: Event) => void
  filters: MobilityFilterOptions | null
  /** The people who may write (HR). Everybody else reads the list with the switches off their keys. */
  canEdit: boolean
  /** Called once the server has accepted a change, so the screen reads the filters again. */
  onChanged: () => void | Promise<void>
}) {
  const roles = filters?.jobroles ?? []
  const marked = markedRoleIds(filters)
  const flagged = filters?.critical_roles_flagged === true

  /*
   * What the server answered for the roles flipped since the filters were read, so a switch shows the saved state even when reading the filters again fails. It belongs to ONE reading of
   * the filters: when the screen reads them again, `base` is no longer the filters in hand and these answers are set aside (the new reading is the truth).
   */
  const [answered, setAnswered] = React.useState<{ base: MobilityFilterOptions | null; marks: Record<string, boolean>; flagged: boolean | null }>({ base: filters, marks: {}, flagged: null })
  const current = answered.base === filters ? answered : { base: filters, marks: {} as Record<string, boolean>, flagged: null }
  const isOn = (id: string) => (id in current.marks ? current.marks[id] : marked.has(id))
  const anyMarked = current.flagged ?? flagged

  const [busyId, setBusyId] = React.useState<string | null>(null)
  const [error, setError] = React.useState<string | null>(null)

  const flip = async (id: string, next: boolean) => {
    if (busyId !== null || !canEdit) return
    setBusyId(id)
    setError(null)
    try {
      const response = await mobilityService.setCriticalRole(Number(id), next)
      if (response.status !== 1) {
        setError(response.message || 'That could not be saved.')
        return
      }
      const saved = response.data
      setAnswered((state) => {
        const base = state.base === filters ? state : { base: filters, marks: {} as Record<string, boolean>, flagged: null }
        return { base: filters, marks: { ...base.marks, [id]: saved?.is_critical ?? next }, flagged: saved?.critical_roles_flagged ?? base.flagged }
      })
      await onChanged()
    } catch (failure) {
      setError(failure instanceof Error && failure.message ? failure.message : 'That could not be saved.')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[460px]" onCloseAutoFocus={onCloseAutoFocus}>
        <DialogHeader>
          <DialogTitle>Critical roles</DialogTitle>
          <DialogDescription>{criticalRolesIntro(anyMarked)}</DialogDescription>
        </DialogHeader>

        {roles.length === 0 ? (
          <p className="text-sm text-muted-foreground">This organisation has no job roles yet.</p>
        ) : (
          <ul className="max-h-[50vh] divide-y divide-border overflow-y-auto rounded-lg border border-border">
            {roles.map((role) => {
              const id = String(role.value)
              const on = isOn(id)
              return (
                <li key={id}>
                  <label className="flex cursor-pointer items-center justify-between gap-4 px-3 py-2.5 text-sm text-foreground">
                    <span className="min-w-0 truncate">{role.label}</span>
                    <Switch
                      size="sm"
                      checked={on}
                      disabled={!canEdit || busyId !== null}
                      aria-label={`${role.label} is critical`}
                      onChange={(event) => void flip(id, event.target.checked)}
                    />
                  </label>
                </li>
              )
            })}
          </ul>
        )}

        {!canEdit && <p className="text-xs text-muted-foreground">Only HR can change which roles are critical.</p>}

        {error && (
          <p role="alert" className="rounded-md border border-destructive/40 bg-card px-3 py-2 text-xs text-foreground">
            {error}
          </p>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
