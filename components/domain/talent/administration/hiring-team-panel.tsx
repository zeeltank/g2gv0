'use client'

/**
 * The hiring team roster — Talent → Administration → Hiring team.
 *
 * The tab was labelled "Permissions", which it is not: it lists who recruits,
 * screens and interviews and grants nobody anything. It rendered "Module Under
 * Construction" before that. It is real now: `talent_team_members` had 0 rows and no code
 * path anywhere, and audit F-59 had it down for deletion. It is kept instead,
 * tenant-scoped, and this is the screen that makes it worth keeping.
 *
 * The roster is not decoration. `department_id` on these rows is already read by
 * the department merge/delete engine, so a member counted here shows up as
 * "N team members" in the confirmation dialog when somebody tries to delete
 * their department.
 *
 * Roles and rights (25 Dec 2026). The roles are the organisation's own list from the
 * server (Manage roles), not a constant. Each member shows the role they hold, the system
 * role they really have and, when that system role cannot open Recruitment, one plain
 * sentence with the two places to change it. A hiring role carries no rights of its own.
 * The roster is read by the recruiting roles or a role that holds Edit on this screen; every
 * button follows `permissions`, the server's own answer about this caller.
 */

import React from 'react'
import Link from 'next/link'
import { Plus, Users, UserPlus, Trash2, Loader2, AlertCircle, Settings2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Card } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { StatusBadge } from '@/components/ui/status-badge'
import { DashboardFilters } from '@/components/shared/dashboard'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { CustomFieldsSection } from '@/components/domain/fields/custom-fields-section'
import { ManageFieldsLink } from '@/components/domain/fields/manage-fields-link'
import { useCustomFields } from '@/lib/fields/use-custom-fields'
import { countActive, selectField } from '@/lib/talent/filter-state'
import { useReturnFocus } from '@/hooks/use-return-focus'
import { useSidebarNavigation } from '@/hooks/use-sidebar-navigation'
import { EMPLOYEE_DIRECTORY_ACCESS_LINK, ROLE_PERMISSIONS_ACCESS_LINK } from '@/lib/gtg-navigation'
import { isPermissionRefusal } from '@/components/domain/talent/onboarding/screen-access'
import {
  hiringTeamService,
  type AssignableEmployee,
  type HiringRole,
  type HiringTeamMember,
  type HiringTeamResponse,
} from '@/services/talent/hiring-team'
import { HiringRolesDialog } from './hiring-roles-dialog'

/** Each built-in role reads differently at a glance, and consistently with the rest of Talent; a role the organisation made, and a role that is switched off, read plain. */
function roleVariant(member: HiringTeamMember) {
  if (member.role_active === false) return 'inactive' as const
  switch (member.role_key ?? member.role.toLowerCase().replace(/\s+/g, '_')) {
    case 'hr_manager':
      return 'processing' as const
    case 'recruiter':
      return 'active' as const
    default:
      return 'default' as const
  }
}

// Nothing is drawn as writable until the server has said what the caller may do.
const EMPTY: HiringTeamResponse = {
  members: [],
  summary: { total: 0, active: 0, by_role: {} },
  roles: [],
  rolesEditable: false,
  assignable: [],
  assignable_total: 0,
  assignable_capped: false,
  departments: [],
  permissions: { can_manage: false, can_add: false, can_edit: false, can_delete: false },
}

export function HiringTeamPanel() {
  const [data, setData] = React.useState<HiringTeamResponse>(EMPTY)
  const [isLoading, setIsLoading] = React.useState(true)
  const [loadError, setLoadError] = React.useState<string | null>(null)
  // The server refused the roster (403): one plain sentence, nothing to press, and not the "no one on the team yet" state.
  const [refused, setRefused] = React.useState(false)

  const [search, setSearch] = React.useState('')
  const [roleFilter, setRoleFilter] = React.useState('all')
  // 'all', 'active' or 'inactive': whether the person is switched on in the team.
  const [statusFilter, setStatusFilter] = React.useState('all')

  const [isAddOpen, setIsAddOpen] = React.useState(false)
  const [isRolesOpen, setIsRolesOpen] = React.useState(false)
  // Both dialogs are opened from state, so focus goes back to the button that opened them (a dialog with no trigger lets it fall to the page).
  const addFocus = useReturnFocus()
  const rolesFocus = useReturnFocus()
  // Set when the roles were changed in the dialog: the roster is read again, once, when the dialog closes.
  const rolesChanged = React.useRef(false)
  const [pendingId, setPendingId] = React.useState<number | null>(null)
  // Who is about to be removed. Removing is asked about first: it takes the person
  // off every screen that lists the team, and nothing here puts them back.
  const [confirmRemoval, setConfirmRemoval] = React.useState<HiringTeamMember | null>(null)
  // Said after an add whose member was saved but whose custom fields were not (the server says so in its reply); null otherwise.
  const [addedNotice, setAddedNotice] = React.useState<string | null>(null)

  const [reloadToken, setReloadToken] = React.useState(0)

  /*
   * The fetch lives in the effect and every setState happens after an await, so
   * nothing is set synchronously while the effect body runs - that is what
   * react-hooks/set-state-in-effect objects to, and it is a real cascade, not a
   * lint nicety. Refreshing after a change bumps the token from an event
   * handler, where setting state immediately is fine.
   */
  React.useEffect(() => {
    let cancelled = false

    void (async () => {
      try {
        const next = await hiringTeamService.list()
        if (cancelled) return
        setData(next)
        setLoadError(null)
        setRefused(false)
      } catch (error) {
        if (cancelled) return
        // A refusal is not a fault: it says so once and offers nothing to press (asking again can only be refused again).
        if (isPermissionRefusal(error)) {
          setRefused(true)
          setLoadError(null)
        } else {
          setLoadError(error instanceof Error ? error.message : 'The hiring team could not be loaded.')
        }
      } finally {
        if (!cancelled) setIsLoading(false)
      }
    })()

    return () => {
      cancelled = true
    }
  }, [reloadToken])

  const refresh = React.useCallback(() => {
    setIsLoading(true)
    setReloadToken((token) => token + 1)
  }, [])

  // Filtering client-side: the roster is a team, not a dataset, and a round trip
  // per keystroke would be slower than the list is long.
  const visible = React.useMemo(() => {
    const term = search.trim().toLowerCase()
    return data.members.filter((m) => {
      if (roleFilter !== 'all' && m.role !== roleFilter) return false
      if (statusFilter === 'active' && !m.active) return false
      if (statusFilter === 'inactive' && m.active) return false
      if (!term) return true
      return (
        m.name.toLowerCase().includes(term) ||
        (m.department ?? '').toLowerCase().includes(term) ||
        (m.employee_no ?? '').toLowerCase().includes(term)
      )
    })
  }, [data.members, roleFilter, statusFilter, search])

  // The roles the filter offers: the ones that are switched on, then any other role a person still holds (one that has since been switched off).
  const roleNames = React.useMemo(() => {
    const names = data.roles.map((role) => role.name)
    for (const member of data.members) {
      if (!names.includes(member.role)) names.push(member.role)
    }
    return names
  }, [data.roles, data.members])

  const toggleActive = async (member: HiringTeamMember) => {
    setPendingId(member.id)
    try {
      await hiringTeamService.update(member.id, { active: !member.active })
      refresh()
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'That change could not be saved.')
    } finally {
      setPendingId(null)
    }
  }

  const changeRole = async (member: HiringTeamMember, roleId: string) => {
    setPendingId(member.id)
    try {
      await hiringTeamService.update(member.id, { role_id: Number(roleId) })
      refresh()
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'That change could not be saved.')
    } finally {
      setPendingId(null)
    }
  }

  const remove = async (member: HiringTeamMember) => {
    setPendingId(member.id)
    try {
      await hiringTeamService.remove(member.id)
      refresh()
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'That person could not be removed.')
    } finally {
      setPendingId(null)
    }
  }

  if (refused) {
    return (
      <div className="max-w-[1400px]">
        <Card className="shadow-sm border-border/60 p-6">
          <p role="alert" className="text-sm text-foreground">You do not have access to this.</p>
        </Card>
      </div>
    )
  }

  const { permissions } = data
  const canManageRoles = permissions.can_manage && data.rolesEditable
  const filtersOn = countActive([search, roleFilter, statusFilter]) > 0

  return (
    <div className="@container/roster flex flex-col gap-6 max-w-[1400px]">
      {/* Role counts, one card for each role that is switched on. Every role shows even at
          zero, so the header keeps its shape as people are added and removed. */}
      <div className="grid grid-cols-1 gap-4 @2xl/roster:grid-cols-4">
        <Card className="p-4 shadow-sm border-border/60">
          <span className="text-xs font-medium text-muted-foreground">On the team</span>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-foreground tabular-nums">{data.summary.total}</span>
            <span className="text-xs text-muted-foreground tabular-nums">{data.summary.active} active</span>
          </div>
        </Card>
        {data.roles.map((role) => (
          <Card key={role.role_key} className="p-4 shadow-sm border-border/60">
            <span className="text-xs font-medium text-muted-foreground">{role.name}</span>
            <div className="mt-1 text-2xl font-bold text-foreground tabular-nums">
              {data.summary.by_role[role.name] ?? 0}
            </div>
          </Card>
        ))}
      </div>

      <Card className="shadow-sm overflow-hidden border-border/60">
        <div className="p-4 border-b border-border flex flex-col gap-4 bg-surface">
          <div className="flex flex-col">
            <h2 className="text-base font-bold text-foreground">Hiring team</h2>
            <p className="text-xs text-muted-foreground">
              Who in this institute recruits, screens and interviews.
            </p>
          </div>
          {/* The one filter row (kit): search, Role, Status, Clear filters; the two buttons the caller may press sit at the right end. The roles are the server's own list. */}
          <DashboardFilters
            ariaLabel="Hiring team filters"
            search={{ value: search, onSearch: setSearch, placeholder: 'Search name, department or employee number', label: 'Search the hiring team' }}
            fields={[
              selectField({ key: 'role', label: 'Role', value: roleFilter, options: roleNames.map((name) => ({ label: name, value: name })), onChange: setRoleFilter, empty: 'all' }),
              selectField({
                key: 'status',
                label: 'Status',
                value: statusFilter,
                options: [{ label: 'Active', value: 'active' }, { label: 'Inactive', value: 'inactive' }],
                onChange: setStatusFilter,
                empty: 'all',
              }),
            ]}
            canReset={filtersOn}
            onReset={() => {
              setSearch('')
              setRoleFilter('all')
              setStatusFilter('all')
            }}
            trailing={
              canManageRoles || permissions.can_add ? (
                <>
                  {canManageRoles && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-9 gap-1.5"
                      onClick={(event) => {
                        rolesFocus.remember(event.currentTarget)
                        setIsRolesOpen(true)
                      }}
                    >
                      <Settings2 className="size-4" />
                      Manage roles
                    </Button>
                  )}
                  {permissions.can_add && (
                    <Button
                      size="sm"
                      className="h-9 gap-1.5"
                      onClick={(event) => {
                        addFocus.remember(event.currentTarget)
                        setIsAddOpen(true)
                      }}
                    >
                      <Plus className="size-4" />
                      Add member
                    </Button>
                  )}
                </>
              ) : undefined
            }
          />
        </div>

        {loadError && (
          <div className="flex items-start gap-2 border-b border-destructive/30 bg-card px-4 py-3">
            <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
            <p className="flex-1 text-xs text-foreground">{loadError}</p>
            <Button size="sm" variant="outline" className="h-7 shrink-0" onClick={refresh}>Try again</Button>
          </div>
        )}

        {addedNotice && (
          <div role="alert" className="flex items-start gap-2 border-b border-destructive/30 bg-card px-4 py-3">
            <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
            <p className="text-xs text-foreground">{addedNotice}</p>
          </div>
        )}

        {isLoading ? (
          <div className="flex h-48 items-center justify-center">
            <Loader2 className="size-6 animate-spin text-primary" />
          </div>
        ) : data.members.length === 0 ? (
          /* Honest empty state: the roster is empty, which is different from the
             module being unbuilt — which is what this tab used to claim. */
          <div className="flex flex-col items-center justify-center gap-3 px-8 py-16 text-center">
            <div className="rounded-full bg-muted/50 p-4">
              <Users className="size-7 text-muted-foreground" />
            </div>
            <h3 className="text-base font-semibold text-foreground">No one on the hiring team yet</h3>
            <p className="max-w-sm text-sm text-muted-foreground">
              Add the people who run recruitment here. Their department also appears
              when somebody tries to delete or merge it.
            </p>
            {permissions.can_add && (
              <Button
                size="sm"
                className="mt-1 gap-1.5"
                onClick={(event) => {
                  addFocus.remember(event.currentTarget)
                  setIsAddOpen(true)
                }}
              >
                <UserPlus className="size-4" />
                Add the first member
              </Button>
            )}
          </div>
        ) : visible.length === 0 ? (
          <div className="px-8 py-14 text-center">
            <p className="text-sm text-muted-foreground">
              No one matches that filter. {data.members.length} {data.members.length === 1 ? 'person is' : 'people are'} on the team.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="border-b-border bg-surface hover:bg-surface">
                  <TableHead className="text-xs font-medium">Member</TableHead>
                  <TableHead className="text-xs font-medium">Role</TableHead>
                  <TableHead className="text-xs font-medium">System role</TableHead>
                  <TableHead className="text-xs font-medium">Department</TableHead>
                  <TableHead className="text-xs font-medium">Status</TableHead>
                  <TableHead className="text-right text-xs font-medium">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visible.map((member) => (
                  <TableRow key={member.id} className="border-b-border/40">
                    <TableCell className="py-3">
                      <div className="flex items-center gap-3">
                        <div className="flex size-8 shrink-0 items-center justify-center rounded-full border bg-muted text-xs font-bold text-muted-foreground">
                          {member.initials}
                        </div>
                        <div className="flex min-w-0 flex-col">
                          <span className="truncate text-sm font-semibold text-foreground">{member.name}</span>
                          <span className="truncate text-xs text-muted-foreground">
                            {member.employee_no ?? member.email ?? '—'}
                          </span>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="py-3">
                      <RoleCell
                        member={member}
                        roles={data.roles}
                        editable={permissions.can_edit && data.rolesEditable}
                        busy={pendingId === member.id}
                        onChange={(roleId) => void changeRole(member, roleId)}
                      />
                    </TableCell>
                    <TableCell className="py-3">
                      <SystemRoleCell member={member} />
                    </TableCell>
                    <TableCell className="py-3 text-sm text-foreground">{member.department ?? '—'}</TableCell>
                    <TableCell className="py-3">
                      <StatusBadge variant={member.active ? 'active' : 'inactive'} className="text-xs">
                        {member.active ? 'Active' : 'Inactive'}
                      </StatusBadge>
                    </TableCell>
                    <TableCell className="py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        {permissions.can_edit && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-xs"
                            disabled={pendingId === member.id}
                            onClick={() => void toggleActive(member)}
                          >
                            {member.active ? 'Deactivate' : 'Activate'}
                          </Button>
                        )}
                        {permissions.can_delete && (
                          <Button
                            size="icon"
                            variant="ghost"
                            className="size-7 text-destructive"
                            title={`Remove ${member.name} from the hiring team`}
                            aria-label={`Remove ${member.name} from the hiring team`}
                            disabled={pendingId === member.id}
                            onClick={() => setConfirmRemoval(member)}
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>

      <AlertDialog open={confirmRemoval !== null} onOpenChange={(open) => !open && setConfirmRemoval(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {confirmRemoval?.name ?? 'this person'} from the hiring team?</AlertDialogTitle>
            <AlertDialogDescription>
              They stop appearing in Assign recruiter and in the interview panel picker. Their employee record is not touched, and they can be added again later.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button variant="outline" onClick={() => setConfirmRemoval(null)}>Cancel</Button>
            <Button
              variant="destructive"
              onClick={() => {
                const member = confirmRemoval
                // Closed before the call, so a slow request cannot be confirmed twice.
                setConfirmRemoval(null)
                if (member) void remove(member)
              }}
            >
              Remove from team
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Keyed on open, so the form starts empty every time it is opened. That
          is React's own way of resetting state - an effect that clears the
          fields on open sets state synchronously and cascades a render. */}
      <AddMemberDialog
        key={isAddOpen ? 'open' : 'closed'}
        open={isAddOpen}
        onOpenChange={setIsAddOpen}
        onCloseAutoFocus={addFocus.onCloseAutoFocus}
        data={data}
        onAdded={(answersNotice) => {
          setAddedNotice(answersNotice ? `Added to the hiring team.${answersNotice}` : null)
          setIsAddOpen(false)
          refresh()
        }}
      />

      <HiringRolesDialog
        key={isRolesOpen ? 'roles-open' : 'roles-closed'}
        open={isRolesOpen}
        onOpenChange={(open) => {
          setIsRolesOpen(open)
          // What the cards, the filter and the Add dialog list is read again once the person is done changing roles.
          if (!open && rolesChanged.current) {
            rolesChanged.current = false
            refresh()
          }
        }}
        onCloseAutoFocus={rolesFocus.onCloseAutoFocus}
        onChanged={() => {
          rolesChanged.current = true
        }}
      />
    </div>
  )
}

/* ------------------------------------------------------------------ */

/**
 * The role a person holds. With the right to edit, it is a select to change it; the role they hold is always in it, marked when it has since been switched off. Without,
 * it is the role's name (and "(inactive role)" when the role is switched off: such a person no longer counts for Assign recruiter or the interview panel picker).
 */
function RoleCell({
  member,
  roles,
  editable,
  busy,
  onChange,
}: {
  member: HiringTeamMember
  roles: HiringRole[]
  editable: boolean
  busy: boolean
  onChange: (roleId: string) => void
}) {
  const inactive = member.role_active === false

  if (!editable || member.role_id === null) {
    return (
      <div className="flex flex-col gap-0.5">
        <StatusBadge variant={roleVariant(member)} className="w-fit text-xs">
          {member.role}
        </StatusBadge>
        {inactive && <span className="text-xs text-muted-foreground">(inactive role)</span>}
      </div>
    )
  }

  const held = String(member.role_id)
  const options = roles.filter((role) => role.id !== null).map((role) => ({ label: role.name, value: String(role.id) }))
  if (!options.some((option) => option.value === held)) {
    options.unshift({ label: `${member.role} (inactive role)`, value: held })
  }

  return (
    <Select
      value={held}
      onChange={(next) => {
        if (next !== held) onChange(next)
      }}
      size="sm"
      disabled={busy}
      aria-label={`Role of ${member.name}`}
      options={options}
    />
  )
}

/** The system role a person really has, and, when it cannot open Recruitment, one plain sentence with the two places to change that. Nothing is changed from here. */
function SystemRoleCell({ member }: { member: HiringTeamMember }) {
  if (!member.system_role) return <span className="text-sm text-muted-foreground">—</span>

  return (
    <div className="flex flex-col gap-1.5">
      <StatusBadge variant="default" className="w-fit text-xs">
        {member.system_role.name}
      </StatusBadge>
      {member.can_open_recruitment === false && <NoRecruitmentAccess member={member} />}
    </div>
  )
}

/**
 * Its own component so the sidebar lookup (which needs the app's providers) is only made when there is something to say. A link is drawn only when this person's own menu
 * holds the screen: a link they cannot open would only lead to the dashboard.
 */
function NoRecruitmentAccess({ member }: { member: HiringTeamMember }) {
  const { resolveAccessLink } = useSidebarNavigation()
  const directory = resolveAccessLink(EMPLOYEE_DIRECTORY_ACCESS_LINK)
  const permissions = resolveAccessLink(ROLE_PERMISSIONS_ACCESS_LINK)
  const firstName = member.name.split(' ')[0]

  return (
    <div className="flex max-w-xs flex-col gap-1 rounded-md border border-border bg-card px-2.5 py-2">
      <p className="text-xs text-foreground">
        {`${firstName}'s system role is ${member.system_role?.name ?? 'not set'}, which cannot open Recruitment.`}
      </p>
      <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
        {directory !== '/dashboard' && (
          <Link href={directory} className="text-primary underline underline-offset-2">
            Change their system role in Employee Directory
          </Link>
        )}
        {permissions !== '/dashboard' && (
          <Link href={permissions} className="text-primary underline underline-offset-2">
            Change what that role can open in Roles &amp; Permissions
          </Link>
        )}
      </p>
    </div>
  )
}

/* ------------------------------------------------------------------ */

/** What a role is called in a select: its id, or (a server older than this screen has no ids) its name. */
function roleValue(role: HiringRole): string {
  return role.id !== null ? String(role.id) : role.name
}

function AddMemberDialog({
  open,
  onOpenChange,
  onCloseAutoFocus,
  data,
  onAdded,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCloseAutoFocus: (event: Event) => void
  data: HiringTeamResponse
  onAdded: (answersNotice: string) => void
}) {
  const [userId, setUserId] = React.useState('')
  // The first role that is switched on: the server's own list, not a word typed here.
  const [roleKey, setRoleKey] = React.useState(data.roles[0] ? roleValue(data.roles[0]) : '')
  const [departmentId, setDepartmentId] = React.useState('')
  const [error, setError] = React.useState<string | null>(null)
  const [isSaving, setIsSaving] = React.useState(false)
  // The picker asks the server as the person types (every word must match the name, the employee number or the e-mail). null = nothing typed: the roster's own list.
  const [typed, setTyped] = React.useState('')
  const [found, setFound] = React.useState<{ items: AssignableEmployee[]; total: number; capped: boolean } | null>(null)
  const [picked, setPicked] = React.useState<AssignableEmployee | null>(null)
  const custom = useCustomFields({ entity: 'talent_team_members', surface: 'create', recordId: null, enabled: open })

  const people = found?.items ?? data.assignable
  const total = found?.total ?? data.assignable_total
  const capped = found?.capped ?? data.assignable_capped

  // 300 ms after the last key. Every setState is inside the timer, after an await, never in the effect body itself.
  React.useEffect(() => {
    const term = typed.trim()
    if (!open || term === '') return

    let cancelled = false
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const next = await hiringTeamService.searchAssignable(term)
          if (cancelled) return
          setFound({ items: next.assignable, total: next.assignable_total, capped: next.assignable_capped })
        } catch (err) {
          if (!cancelled) setError(err instanceof Error ? err.message : 'The people could not be searched.')
        }
      })()
    }, 300)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [typed, open])

  const options = React.useMemo(() => {
    const rows = picked && !people.some((person) => person.id === picked.id) ? [picked, ...people] : people
    return rows.map((a) => ({
      label: a.employee_no ? `${a.name} (${a.employee_no})` : a.name,
      value: String(a.id),
    }))
  }, [people, picked])

  // Picking a person defaults the department to theirs — the common case, still
  // editable for somebody who recruits for a department other than their own.
  const onPickUser = (value: string) => {
    setUserId(value)
    const person = people.find((a) => String(a.id) === value) ?? (picked && String(picked.id) === value ? picked : null)
    if (person) setPicked(person)
    if (person?.department_id) setDepartmentId(String(person.department_id))
  }

  const submit = async () => {
    if (!userId) {
      setError('Choose which employee to add.')
      return
    }
    const role = data.roles.find((candidate) => roleValue(candidate) === roleKey)
    if (!role) {
      setError('Choose a role for this person.')
      return
    }
    if (custom.loading) return
    if (!custom.validate()) {
      setError('Some additional details need attention.')
      return
    }

    setIsSaving(true)
    setError(null)
    try {
      const added = await hiringTeamService.add({
        user_id: Number(userId),
        ...(role.id !== null ? { role_id: role.id } : { role: role.name }),
        department_id: departmentId ? Number(departmentId) : null,
        ...(Object.keys(custom.payload).length > 0 ? { custom_fields: custom.payload } : {}),
      })
      onAdded(added.answers_notice)
    } catch (err) {
      custom.applyServerErrors(err instanceof Error ? err : null)
      // Inside the dialog, above the fields — a validation failure belongs where
      // the fields that caused it are, not in a toast that outlives the form.
      setError(err instanceof Error ? err.message : 'That person could not be added.')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" onCloseAutoFocus={onCloseAutoFocus}>
        <DialogHeader>
          <DialogTitle>Add to the hiring team</DialogTitle>
          <DialogDescription>
            Anyone already on the team, and anyone whose account is switched off, is left out of this list.
          </DialogDescription>
        </DialogHeader>

        {error && (
          <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-card px-3 py-2">
            <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
            <p className="text-xs text-foreground">{error}</p>
          </div>
        )}

        <div className="flex flex-col gap-4 py-1">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="ht-find" className="text-xs font-medium text-foreground">Find an employee</label>
            <Input
              id="ht-find"
              value={typed}
              onChange={(e) => {
                setTyped(e.target.value)
                // an emptied box goes back to the list the roster came with
                if (e.target.value.trim() === '') setFound(null)
              }}
              placeholder="Type a name, employee number or e-mail"
              className="h-9 text-sm"
              autoComplete="off"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="ht-user" className="text-xs font-medium text-foreground">Employee</label>
            <Select
              id="ht-user"
              value={userId}
              onChange={onPickUser}
              placeholder={options.length ? 'Select an employee' : typed.trim() ? 'No one matches that' : 'Everyone is already on the team'}
              disabled={options.length === 0}
              options={options}
            />
            {capped && (
              <p className="text-xs text-muted-foreground">
                Showing the first {people.length} of {total}: type to narrow.
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="ht-role" className="text-xs font-medium text-foreground">Role</label>
            <Select
              id="ht-role"
              value={roleKey}
              onChange={setRoleKey}
              placeholder={data.roles.length ? 'Select a role' : 'No role is switched on'}
              disabled={data.roles.length === 0}
              options={data.roles.map((r) => ({ label: r.name, value: roleValue(r) }))}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="ht-dept" className="text-xs font-medium text-foreground">
              Department <span className="font-normal text-muted-foreground">(optional)</span>
            </label>
            <Select
              id="ht-dept"
              value={departmentId}
              onChange={setDepartmentId}
              placeholder="No department"
              options={data.departments.map((d) => ({ label: d.name, value: String(d.id) }))}
            />
            <p className="text-xs text-muted-foreground">
              Also shown when this department is deleted or merged.
            </p>
          </div>

          <CustomFieldsSection
            entity="talent_team_members"
            surface="create"
            recordId={null}
            fields={custom.fields}
            values={custom.values}
            onChange={custom.setValues}
            errors={custom.errors}
          />
          {custom.canManage ? <ManageFieldsLink entity="talent_team_members" surface="create" /> : null}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isSaving}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} disabled={isSaving || !userId || custom.loading} className="gap-1.5">
            {isSaving && <Loader2 className="size-4 animate-spin" />}
            Add member
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
