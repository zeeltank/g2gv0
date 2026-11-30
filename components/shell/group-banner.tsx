'use client'

import { useState } from 'react'
import { useAuth } from '@/hooks/use-auth'
import { useGroupMe } from '@/hooks/use-group-me'
import { readLaravelSession } from '@/lib/laravel-session'
import { describeGroupError, groupService } from '@/services/group'

/**
 * "VIEWING <INSTITUTE> AS GROUP ADMIN" - a slim bar under the header, shown only
 * while a group admin is inside a branch.
 *
 * Everything on screen then belongs to the branch, and the person doing it is the
 * group's admin acting as a delegate there; this is the one place that says so, and
 * the one-click way back. It renders NOTHING otherwise - not an empty strip, not a
 * reserved row - so ordinary users and group admins at the parent lose no height.
 *
 * Returning replaces the session the same way entering did, so it ends the same
 * way: `applySwitchedSession` stores the parent's fresh token and reloads.
 */
export function GroupBanner() {
  const { applySwitchedSession } = useAuth()
  const { me } = useGroupMe()
  const [returning, setReturning] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (me?.is_group_admin !== true || me.is_inside_branch !== true) return null

  const orgName = readLaravelSession()?.org_name?.trim() || 'this institute'

  async function returnToGroup() {
    if (returning) return

    setError(null)
    setReturning(true)

    try {
      applySwitchedSession(await groupService.returnToGroup())
    } catch (caught) {
      setError(describeGroupError(caught, 'Could not return to the group. Please try again.'))
      setReturning(false)
    }
  }

  return (
    <div
      role="status"
      className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-border bg-accent px-4 py-1.5 text-sm text-accent-foreground md:px-6"
    >
      <span className="min-w-0 truncate">
        Viewing <span className="font-semibold">{orgName}</span> as group admin
      </span>
      <button
        type="button"
        onClick={() => void returnToGroup()}
        disabled={returning}
        className="rounded-md border border-border bg-background px-2.5 py-0.5 text-xs font-semibold text-foreground transition-colors duration-200 outline-none hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
      >
        {returning ? 'Returning…' : 'Return to group'}
      </button>
      {error && (
        <span role="alert" className="text-xs text-destructive">
          {error}
        </span>
      )}
    </div>
  )
}
