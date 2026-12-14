'use client'

import { useMemo, useState } from 'react'
import { Plus, Search, ShieldCheck, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { peopleLabel } from '@/lib/role-permissions'
import type { RoleProfile } from '@/services/navigation/menu-rights'

/** How much of the menu a role opens, in the corner of its row. Nothing is said when the server did not say. */
function ScreensCue({ role }: { role: RoleProfile }) {
  const screens = role.granted_screens
  if (typeof screens !== 'number') return null
  if (screens === 0) {
    return <span className="shrink-0 text-amber-700 dark:text-amber-400">No screens</span>
  }
  return <span className="shrink-0">{screens === 1 ? '1 screen' : `${screens} screens`}</span>
}

/** The left pane: every role of the organization, with a search box and, for an administrator, Add. */
export function RoleList({
  roles,
  loading,
  failed = false,
  activeRoleId,
  canManage,
  onSelect,
  onAdd,
}: {
  roles: RoleProfile[]
  loading: boolean
  /** The roles could not be loaded: nothing is drawn in the list (the pane beside it says why), not placeholders and not "No roles found". */
  failed?: boolean
  activeRoleId: string
  /** Add is only offered to somebody who can create a role. */
  canManage: boolean
  onSelect: (role: RoleProfile) => void
  onAdd: () => void
}) {
  const [searchQuery, setSearchQuery] = useState('')

  const filteredRoles = useMemo(
    () => roles.filter((role) => role.name.toLowerCase().includes(searchQuery.toLowerCase())),
    [searchQuery, roles],
  )

  return (
    <div className="flex w-80 flex-col rounded-xl border bg-card shadow-sm overflow-hidden shrink-0">
      <div className="px-4 border-b bg-muted/20 shrink-0 h-[116px] flex flex-col justify-center gap-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-primary" />
            Access Roles
          </h2>
          {canManage && (
            <Button
              size="sm"
              variant="ghost"
              onClick={onAdd}
              className="h-8 px-2 text-primary cursor-pointer hover:bg-primary/10 active:scale-95 transition-all duration-200"
            >
              <Plus className="h-4 w-4 mr-1" /> Add
            </Button>
          )}
        </div>
        <div className="relative">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <input
            type="text"
            aria-label="Search roles"
            placeholder="Search roles..."
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            className="h-9 w-full rounded-md border border-input bg-background pl-9 pr-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {loading && (
          <div className="space-y-2 p-2">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="h-14 animate-pulse rounded-lg bg-muted/40" />
            ))}
          </div>
        )}

        {!loading &&
          filteredRoles.map((role) => {
            const active = activeRoleId === String(role.id)

            return (
              <button
                key={role.id}
                type="button"
                aria-current={active ? 'true' : undefined}
                onClick={() => onSelect(role)}
                className={cn(
                  'w-full text-left px-3 py-3 rounded-lg transition-all duration-300 cursor-pointer flex flex-col gap-1 active:scale-[0.98]',
                  active
                    ? 'bg-primary/10 border border-primary/20 shadow-sm'
                    : 'hover:bg-muted/60 border border-transparent hover:shadow-sm',
                )}
              >
                <div className="flex justify-between items-center w-full">
                  <span className={cn('font-medium text-sm', active ? 'text-primary font-semibold' : 'text-foreground')}>
                    {role.name}
                  </span>
                  <span
                    className="text-xs text-muted-foreground flex items-center gap-1"
                    title={`${peopleLabel(role.user_count)} active on this role`}
                  >
                    <Users className="h-3 w-3" aria-hidden="true" /> {role.user_count}
                  </span>
                </div>
                <div className="flex w-full items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span className="line-clamp-1">{role.description || 'No description'}</span>
                  <ScreensCue role={role} />
                </div>
              </button>
            )
          })}

        {!loading && !failed && filteredRoles.length === 0 && (
          <div className="text-center py-8 text-sm text-muted-foreground">No roles found.</div>
        )}
      </div>
    </div>
  )
}
