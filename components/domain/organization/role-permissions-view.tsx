'use client'

import { lazy, Suspense, useEffect, useState } from 'react'
import { Loader2, Pencil, Save, ShieldCheck, Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Toast } from '@/components/ui/toast'
import { RoleHistoryButton } from '@/components/domain/audit/role-history'
import { cn } from '@/lib/utils'
import { deleteBlockedReason, grantsNothing, peopleLabel, summarizeGrants } from '@/lib/role-permissions'
import type { RolePermissionsResult } from '@/hooks/use-role-permissions'
import type { RoleChanges, RoleProfile } from '@/services/navigation/menu-rights'
import { Notice } from './role-permissions-notices'
import { RoleList } from './role-permissions-role-list'
import {
  AddRoleDialog,
  DeleteRoleDialog,
  DiscardChangesDialog,
  EditRoleDialog,
} from './role-permissions-role-dialogs'

const LazyRolePermissionsMatrix = lazy(() =>
  import('./role-permissions-matrix').then((module) => ({ default: module.RolePermissionsMatrix })),
)

function PermissionsSkeleton() {
  return (
    <div className="flex-1 overflow-y-auto bg-surface p-6">
      <div className="space-y-4">
        {Array.from({ length: 3 }).map((_, index) => (
          <div key={index} className="h-56 animate-pulse rounded-xl border border-border/70 bg-muted/30" />
        ))}
      </div>
    </div>
  )
}

/** Asks the browser to confirm before the tab is closed or reloaded, for as long as `active` is true. */
function useWarnBeforeLeaving(active: boolean) {
  useEffect(() => {
    if (!active) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      // Some browsers only ask when this is set.
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [active])
}

type Dialog = 'add' | 'edit' | 'delete'

/**
 * Role & Permissions, drawn from what `useRolePermissions` returns (it is the same object, passed
 * as props, so a test can render the screen from a fixture).
 *
 * What it adds to the hook is the screen's own state - which dialog is open and what is waiting on
 * the "discard your unsaved changes?" question - and the decisions that are about what to show:
 * a reader sees no controls, a role nobody can reach through gets a warning, a built-in role or one
 * with people in it cannot be deleted.
 */
export function RolePermissionsView({
  roles,
  rolesLoading,
  rolesFailure,
  retryRoles,
  activeRoleId,
  activeRole,
  setActiveRoleId,
  canManage,
  permissions,
  permissionsLoading,
  error,
  staleMessage,
  hasChanges,
  saving,
  saveNotice,
  animateKey,
  toggleAction,
  toggleNodeAll,
  toggleModuleColumn,
  save,
  discardChanges,
  reloadRole,
  dismissSaveNotice,
  createRole,
  updateRole,
  deleteRole,
}: RolePermissionsResult) {
  const [dialog, setDialog] = useState<Dialog | null>(null)
  // What the person asked for while they had unsaved edits, held until they say whether to throw the edits away.
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null)

  useWarnBeforeLeaving(hasChanges)

  const guard = (action: () => void) => {
    if (hasChanges) setPendingAction(() => action)
    else action()
  }

  const confirmDiscard = () => {
    const action = pendingAction
    setPendingAction(null)
    discardChanges()
    action?.()
  }

  const handleSelect = (role: RoleProfile) => {
    if (String(role.id) === activeRoleId) return
    guard(() => setActiveRoleId(String(role.id)))
  }

  const closeDialog = (open: boolean) => {
    if (!open) setDialog(null)
  }

  const submitAdd = async (values: { name: string; description: string }) => {
    const result = await createRole(values)
    if (!result.ok) return result.message
    setDialog(null)
    return null
  }

  const submitEdit = async (values: { name: string; description: string }) => {
    if (!activeRole) return null
    // Only what changed is sent, and a built-in role's name is never in it.
    const changes: RoleChanges = {}
    if (!activeRole.protected && values.name !== activeRole.name) changes.name = values.name
    if (values.description !== (activeRole.description ?? '')) changes.description = values.description
    if (Object.keys(changes).length === 0) {
      setDialog(null)
      return null
    }
    const result = await updateRole(activeRole.id, changes)
    if (!result.ok) return result.message
    setDialog(null)
    return null
  }

  const submitDelete = async (role: RoleProfile) => {
    const result = await deleteRole(role.id)
    return result.ok ? null : result.message
  }

  const grants = permissions.length > 0 ? summarizeGrants(permissions) : null
  const hasPeople = Boolean(activeRole && activeRole.user_count > 0)
  // The tree on screen is the freshest answer (it includes unsaved edits); until it has loaded, the roles list has the same fact.
  const grantsNoScreens = activeRole ? (grants ? grantsNothing(permissions) : activeRole.granted_screens === 0) : false
  const deleteBlocked = activeRole ? deleteBlockedReason(activeRole) : null

  return (
    <>
      <div className="flex h-full min-h-0 gap-6 overflow-hidden">
        <RoleList
          roles={roles}
          loading={rolesLoading}
          failed={rolesFailure !== null}
          activeRoleId={activeRoleId}
          canManage={canManage}
          onSelect={handleSelect}
          onAdd={() => guard(() => setDialog('add'))}
        />

        {/* Right Main Area: Permissions */}
        <div className="flex flex-1 flex-col overflow-hidden rounded-xl border bg-card shadow-sm">
          {activeRole ? (
            <>
              {/* Header */}
              <div className="flex items-center justify-between gap-4 px-6 border-b bg-muted/10 shrink-0 h-[116px]">
                <div className="min-w-0">
                  <h1 className="text-2xl font-bold text-foreground tracking-tight">{activeRole.name} Permissions</h1>
                  <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
                    {activeRole.description ? `${activeRole.description}. ` : ''}
                    Rights apply to the live menu tree - View is what puts a screen in this role&apos;s sidebar.
                  </p>
                </div>
                {canManage && (
                  <Button
                    onClick={save}
                    disabled={!hasChanges || saving}
                    className={cn(
                      'shrink-0 cursor-pointer shadow-sm transition-all duration-300 active:scale-95',
                      hasChanges && !saving
                        ? 'bg-primary text-primary-foreground hover:bg-primary/90 hover:shadow-md hover:-translate-y-0.5'
                        : 'bg-muted text-muted-foreground',
                    )}
                  >
                    {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                    {saving ? 'Saving...' : hasChanges ? 'Save Changes' : 'Saved'}
                  </Button>
                )}
              </div>

              {/* The role at a glance, and what can be done to the role itself */}
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b px-6 py-2 text-sm text-muted-foreground">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  {activeRole.protected && <Badge variant="muted">Built-in role</Badge>}
                  {grants && (
                    <span>
                      {grants.granted} of {grants.total} screens granted
                    </span>
                  )}
                  <span>{peopleLabel(activeRole.user_count)}</span>
                </div>
                <div className="flex items-center gap-2">
                  {/* Renders nothing unless the viewer may read a role's history (the full tier): a button that answered "not found" is not shown. */}
                  <RoleHistoryButton roleId={activeRole.id} roleName={activeRole.name} />
                  {canManage && (
                    <>
                      <Button variant="outline" size="sm" onClick={() => setDialog('edit')}>
                        <Pencil className="size-3.5" aria-hidden="true" /> Edit role
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={deleteBlocked !== null}
                        title={deleteBlocked ?? undefined}
                        // A disabled button swallows pointer events by default, and with them its tooltip: the reason is the point of it.
                        className="disabled:pointer-events-auto disabled:cursor-not-allowed"
                        onClick={() => guard(() => setDialog('delete'))}
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" /> Delete role
                      </Button>
                    </>
                  )}
                </div>
              </div>

              {!canManage && (
                <Notice tone="info">
                  You can view roles and their permissions. Only an administrator can change them.
                </Notice>
              )}

              {hasPeople && grantsNoScreens && (
                <Notice tone="warning">
                  No screens are granted to this role, and {peopleLabel(activeRole.user_count)}{' '}
                  {activeRole.user_count === 1 ? 'holds' : 'hold'} it: they will see an empty menu.
                </Notice>
              )}

              {error && <Notice tone="error">{error}</Notice>}

              {staleMessage && (
                <Notice
                  tone="warning"
                  role="alert"
                  action={
                    <Button variant="outline" size="sm" className="shrink-0" onClick={() => void reloadRole()}>
                      Reload this role
                    </Button>
                  }
                >
                  {staleMessage}
                </Notice>
              )}

              {/* Permissions List */}
              {permissionsLoading ? (
                <PermissionsSkeleton />
              ) : error && permissions.length === 0 ? null : (
                <Suspense fallback={<PermissionsSkeleton />}>
                  <LazyRolePermissionsMatrix
                    modules={permissions}
                    animateKey={animateKey}
                    readOnly={!canManage}
                    onToggleAction={toggleAction}
                    onToggleNodeAll={toggleNodeAll}
                    onToggleModuleColumn={toggleModuleColumn}
                  />
                </Suspense>
              )}
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-muted-foreground flex-col gap-2">
              <ShieldCheck className={cn('h-12 w-12 opacity-20', rolesLoading && 'animate-pulse')} />
              {rolesFailure ? (
                <>
                  <p role="alert" className="max-w-md px-6 text-center text-sm text-destructive">
                    {rolesFailure.message}
                  </p>
                  {rolesFailure.canRetry && (
                    <Button variant="outline" size="sm" onClick={retryRoles}>
                      Retry
                    </Button>
                  )}
                </>
              ) : error ? (
                <p role="alert" className="max-w-md px-6 text-center text-sm text-destructive">
                  {error}
                </p>
              ) : (
                <p>
                  {rolesLoading
                    ? 'Loading roles...'
                    : canManage
                      ? 'Select a role from the sidebar to configure permissions.'
                      : 'Select a role from the sidebar to see its permissions.'}
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      <AddRoleDialog open={dialog === 'add'} onOpenChange={closeDialog} onSubmit={submitAdd} />
      <EditRoleDialog role={activeRole} open={dialog === 'edit'} onOpenChange={closeDialog} onSubmit={submitEdit} />
      <DeleteRoleDialog role={activeRole} open={dialog === 'delete'} onOpenChange={closeDialog} onDelete={submitDelete} />
      <DiscardChangesDialog
        open={pendingAction !== null}
        roleName={activeRole?.name}
        onKeepEditing={() => setPendingAction(null)}
        onDiscard={confirmDiscard}
      />

      {/* A live region, so a screen reader hears the save; the toast inside it floats over the page and takes no room here. */}
      <div role="status" aria-live="polite">
        <Toast message={saveNotice} onDismiss={dismissSaveNotice} />
      </div>
    </>
  )
}
