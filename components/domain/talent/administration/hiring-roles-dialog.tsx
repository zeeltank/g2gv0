'use client'

/**
 * Manage roles: Talent > Administration > Hiring team > Manage roles.
 *
 * The roles a person on the hiring team can hold, and the two things each one decides: whether the person can be chosen in "Assign recruiter", and whether they are listed first
 * when a panel is built for an interview. A role can be linked to a system role, so that the roster can say when a member's own system role cannot open Recruitment.
 *
 * WHAT THIS DOES NOT DO, SAID ON THE SCREEN: it gives nobody any access. What a person can open is decided by their system role in Roles & Permissions, and adding somebody to a
 * hiring role does not change it. A role is switched off, never deleted: the people who hold it keep its name and stop counting for the two options.
 */

import React from 'react'
import { AlertCircle, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { isPermissionRefusal } from '@/components/domain/talent/onboarding/screen-access'
import {
  hiringTeamService,
  type HiringRole,
  type HiringRoleChange,
  type HiringRoleProfile,
  type HiringRolesResponse,
} from '@/services/talent/hiring-team'

type LoadState =
  | { phase: 'loading' }
  | { phase: 'error'; message: string; refused: boolean }
  | { phase: 'ready'; data: HiringRolesResponse }

/** A role name is kept to 30 characters on the server: the box says so before the person finds out. */
const NAME_MAX = 30

export function HiringRolesDialog({
  open,
  onOpenChange,
  onCloseAutoFocus,
  onChanged,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCloseAutoFocus: (event: Event) => void
  /** Called after every change that was saved, so the roster behind the dialog is read again when it closes. */
  onChanged: () => void
}) {
  const [state, setState] = React.useState<LoadState>({ phase: 'loading' })
  const [reloadToken, setReloadToken] = React.useState(0)
  const [pending, setPending] = React.useState<number | 'new' | null>(null)
  const [error, setError] = React.useState<string | null>(null)

  // The new role's form.
  const [name, setName] = React.useState('')
  const [canRecruit, setCanRecruit] = React.useState(false)
  const [canInterview, setCanInterview] = React.useState(true)
  const [profileId, setProfileId] = React.useState('')

  // Every setState happens after an await, never in the effect body itself.
  React.useEffect(() => {
    if (!open) return

    let cancelled = false

    void (async () => {
      try {
        const data = await hiringTeamService.roles()
        if (!cancelled) setState({ phase: 'ready', data })
      } catch (cause) {
        if (cancelled) return
        const refused = isPermissionRefusal(cause)
        setState({
          phase: 'error',
          refused,
          message: refused ? 'You do not have access to this.' : cause instanceof Error ? cause.message : 'The roles could not be loaded.',
        })
      }
    })()

    return () => {
      cancelled = true
    }
  }, [open, reloadToken])

  const data = state.phase === 'ready' ? state.data : null
  const canAdd = !!data && data.ready && data.permissions.can_add
  const canEdit = !!data && data.ready && data.permissions.can_edit

  const replace = (next: HiringRole) =>
    setState((current) =>
      current.phase === 'ready'
        ? { phase: 'ready', data: { ...current.data, roles: current.data.roles.map((role) => (role.id === next.id ? next : role)) } }
        : current,
    )

  const change = async (role: HiringRole, patch: HiringRoleChange) => {
    if (role.id === null) return
    setPending(role.id)
    setError(null)
    try {
      replace(await hiringTeamService.updateRole(role.id, patch))
      onChanged()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'That change could not be saved.')
    } finally {
      setPending(null)
    }
  }

  const add = async () => {
    const trimmed = name.trim()
    if (!trimmed) {
      setError('Give the role a name.')
      return
    }
    setPending('new')
    setError(null)
    try {
      const created = await hiringTeamService.createRole({
        name: trimmed,
        can_recruit: canRecruit,
        can_interview: canInterview,
        profile_id: profileId ? Number(profileId) : null,
      })
      setState((current) => (current.phase === 'ready' ? { phase: 'ready', data: { ...current.data, roles: [...current.data.roles, created] } } : current))
      setName('')
      setCanRecruit(false)
      setCanInterview(true)
      setProfileId('')
      onChanged()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'That role could not be added.')
    } finally {
      setPending(null)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl" onCloseAutoFocus={onCloseAutoFocus}>
        <DialogHeader>
          <DialogTitle>Manage hiring roles</DialogTitle>
          <DialogDescription>
            These roles do not give anyone access by themselves. What a person can open is decided by their system role in Roles &amp; Permissions.
          </DialogDescription>
        </DialogHeader>

        {error && (
          <div role="alert" className="flex items-start gap-2 rounded-md border border-destructive/30 bg-card px-3 py-2">
            <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
            <p className="text-xs text-foreground">{error}</p>
          </div>
        )}

        {state.phase === 'loading' && (
          <div className="flex h-32 items-center justify-center">
            <Loader2 className="size-6 animate-spin text-primary" />
          </div>
        )}

        {state.phase === 'error' && (
          <div className="flex flex-col items-start gap-2 rounded-md border border-border bg-card px-3 py-3">
            <p className="text-sm text-foreground">{state.message}</p>
            {!state.refused && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setState({ phase: 'loading' })
                  setReloadToken((token) => token + 1)
                }}
              >
                Try again
              </Button>
            )}
          </div>
        )}

        {data && (
          <div className="flex flex-col gap-4">
            {!data.ready && (
              <p className="rounded-md border border-border bg-card px-3 py-2 text-xs text-foreground">
                Roles cannot be changed until this server is updated. These are the three roles every organisation starts with.
              </p>
            )}

            <ul className="flex flex-col gap-3" aria-label="Hiring roles">
              {data.roles.map((role) => (
                <RoleRow
                  key={role.id ?? role.role_key}
                  role={role}
                  profiles={data.profiles}
                  editable={canEdit}
                  busy={pending === role.id}
                  onChange={(patch) => void change(role, patch)}
                />
              ))}
              {data.roles.length === 0 && <li className="text-sm text-muted-foreground">No roles yet.</li>}
            </ul>

            {canAdd && (
              <section className="flex flex-col gap-3 rounded-lg border border-border bg-card p-3" aria-label="Add a role">
                <h3 className="text-sm font-medium text-foreground">Add a role</h3>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="hr-new-name" className="text-xs font-medium text-foreground">Role name</label>
                  <Input
                    id="hr-new-name"
                    value={name}
                    maxLength={NAME_MAX}
                    onChange={(event) => setName(event.target.value)}
                    placeholder="For example: Panel chair"
                    className="h-9 text-sm"
                    autoComplete="off"
                  />
                </div>
                <label className="flex items-center justify-between gap-3 text-sm text-foreground">
                  <span>Can be assigned as recruiter</span>
                  <Switch checked={canRecruit} onChange={(event) => setCanRecruit(event.target.checked)} aria-label="New role: can be assigned as recruiter" />
                </label>
                <label className="flex items-center justify-between gap-3 text-sm text-foreground">
                  <span>Can sit on interview panels</span>
                  <Switch checked={canInterview} onChange={(event) => setCanInterview(event.target.checked)} aria-label="New role: can sit on interview panels" />
                </label>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="hr-new-profile" className="text-xs font-medium text-foreground">System role</label>
                  <Select
                    id="hr-new-profile"
                    value={profileId}
                    onChange={setProfileId}
                    options={profileOptions(data.profiles, null)}
                  />
                </div>
                <div className="flex justify-end">
                  <Button size="sm" onClick={() => void add()} disabled={pending === 'new' || !name.trim()} className="gap-1.5">
                    {pending === 'new' && <Loader2 className="size-4 animate-spin" />}
                    Add role
                  </Button>
                </div>
              </section>
            )}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** "None", then the system roles that can be linked; a link that is no longer on the list is still shown, so saving something else does not drop it. */
function profileOptions(profiles: HiringRoleProfile[], role: HiringRole | null) {
  const options = [{ label: 'None', value: '' }, ...profiles.map((profile) => ({ label: profile.name, value: String(profile.id) }))]
  if (role && role.profile_id !== null && !profiles.some((profile) => profile.id === role.profile_id)) {
    options.push({ label: role.profile_name ?? 'A role that is no longer offered', value: String(role.profile_id) })
  }
  return options
}

function RoleRow({
  role,
  profiles,
  editable,
  busy,
  onChange,
}: {
  role: HiringRole
  profiles: HiringRoleProfile[]
  editable: boolean
  busy: boolean
  onChange: (patch: HiringRoleChange) => void
}) {
  const locked = !editable || busy || role.id === null

  return (
    <li className="flex flex-col gap-3 rounded-lg border border-border bg-card p-3">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-medium text-foreground">{role.name}</span>
        <span className="text-xs text-muted-foreground tabular-nums">
          {role.member_count} {role.member_count === 1 ? 'person' : 'people'}
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex items-center justify-between gap-3 text-sm text-foreground">
          <span>Can be assigned as recruiter</span>
          <Switch
            checked={role.can_recruit}
            disabled={locked}
            onChange={(event) => onChange({ can_recruit: event.target.checked })}
            aria-label={`${role.name}: can be assigned as recruiter`}
          />
        </label>
        <label className="flex items-center justify-between gap-3 text-sm text-foreground">
          <span>Can sit on interview panels</span>
          <Switch
            checked={role.can_interview}
            disabled={locked}
            onChange={(event) => onChange({ can_interview: event.target.checked })}
            aria-label={`${role.name}: can sit on interview panels`}
          />
        </label>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-foreground">System role</span>
          <Select
            value={role.profile_id === null ? '' : String(role.profile_id)}
            onChange={(value) => onChange({ profile_id: value ? Number(value) : null })}
            options={profileOptions(profiles, role)}
            disabled={locked}
            size="sm"
            aria-label={`${role.name}: system role`}
          />
        </div>
        <label className="flex items-center justify-between gap-3 text-sm text-foreground sm:self-end">
          <span>{role.active ? 'Switched on' : 'Switched off'}</span>
          <Switch
            checked={role.active}
            disabled={locked}
            onChange={(event) => onChange({ active: event.target.checked })}
            aria-label={`${role.name}: switched on`}
          />
        </label>
      </div>
    </li>
  )
}
