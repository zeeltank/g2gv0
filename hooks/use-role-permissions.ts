'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { useAuth } from '@/components/auth/gtg-auth'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import {
  errorMessage,
  errorStatus,
  menuRightsService,
  type MenuRightsResponse,
  type RoleChanges,
  type RoleProfile,
} from '@/services/navigation/menu-rights'
import { clearSidebarCache } from './use-sidebar-navigation'
import {
  applyAction,
  applyModuleColumn,
  applyNodeAll,
  describeRolesFailure,
  saveNoticeText,
  toPermissionTree,
  toRightsPayload,
  withFlagsFrom,
  type ActionKey,
  type PermissionNode,
} from '@/lib/role-permissions'

/**
 * The outcome of creating, renaming or deleting a role. A refusal carries the server's own
 * sentence so the dialog that asked can show it where the person is looking.
 */
export type RoleActionResult<T = void> = { ok: true; data: T } | { ok: false; message: string }

/** Why the roles could not be loaded, in words for the person, and whether asking again could change the answer. */
export interface RolesFailure {
  message: string
  canRetry: boolean
}

export interface RolePermissionsResult {
  roles: RoleProfile[]
  rolesLoading: boolean
  /** Set when the roles could not be loaded and there are none to show (a refused read, a server error); never while they are still loading. */
  rolesFailure: RolesFailure | null
  retryRoles: () => void
  activeRoleId: string
  activeRole: RoleProfile | undefined
  /** Selecting a role throws away unsaved edits: ask first (the screen does) or call `discardChanges` knowingly. */
  setActiveRoleId: (roleId: string) => void
  /** False for somebody who may read this screen but not change it. */
  canManage: boolean

  permissions: PermissionNode[]
  permissionsLoading: boolean
  error: string | null
  /** The server's sentence when a save was refused because the role changed after it was opened, otherwise null. */
  staleMessage: string | null

  hasChanges: boolean
  saving: boolean
  /** A short confirmation of the last save ("Saved"), until it is dismissed. */
  saveNotice: string | null
  /** Bumped whenever a different role's tree is shown, so the matrix can replay its entry animation. */
  animateKey: number

  toggleAction: (nodeId: string, action: ActionKey, value: boolean) => void
  toggleNodeAll: (nodeId: string, value: boolean) => void
  toggleModuleColumn: (moduleId: string, action: ActionKey, value: boolean) => void
  save: () => void
  /** Throws away the unsaved edits and shows the role as it was last read. */
  discardChanges: () => void
  /** Reads the role again and drops the unsaved edits (the way out of a stale save). */
  reloadRole: () => Promise<void>
  dismissSaveNotice: () => void
  createRole: (role: { name: string; description?: string }) => Promise<RoleActionResult<RoleProfile>>
  updateRole: (roleId: number, changes: RoleChanges) => Promise<RoleActionResult>
  deleteRole: (roleId: number) => Promise<RoleActionResult>
}

const EMPTY_TREE: PermissionNode[] = []

const STALE_FALLBACK =
  'Someone else changed this role after you opened it. Reload to see their changes, then make yours again.'

/** Unsaved edits to one role's rights, and the revision they were started from (what a save sends back). */
interface Unsaved {
  roleId: string
  tree: PermissionNode[]
  revision: string | null
}

interface SaveVariables {
  roleId: string
  tree: PermissionNode[]
  revision: string | null
}

/**
 * Drives the Role & Permissions screen off tblmenumaster_g2g /
 * tblgroupwise_rights_g2g: the roles list, the selected role's rights over
 * menu levels 1-3, the local edits, and the save that rewrites them.
 *
 * What is on screen is derived, not copied: it is the person's unsaved edits to the selected
 * role when they have any, and otherwise whatever the server last said. So a refetch in the
 * background can never overwrite edits, and switching roles can never show one role's tree
 * under another's name for even a frame. A save sends the revision the edits were started from;
 * the server answers 409 if anybody has saved that role since, and the screen offers a reload.
 *
 * Saving invalidates the sidebar query as well - editing the role you are
 * signed in under changes your own menu, and a stale sidebar would keep
 * offering links the server has just revoked.
 */
export function useRolePermissions(): RolePermissionsResult {
  const { user } = useAuth()
  const context = getLaravelContext(user)
  const ready = isLaravelContextReady(context)
  const queryClient = useQueryClient()
  // Both reads are keyed by token and institute, so nobody reads what was cached for somebody else; a write addresses the read it has changed through the same base.
  // Written inline on purpose: building a key through a function call (even an imported one) makes the React Compiler lint give up on this hook and reject every useCallback in it.
  const rolesKey = ['role-permissions', 'roles', context.token, context.subInstituteId] as const
  const rightsKeyBase = ['role-permissions', 'rights', context.token, context.subInstituteId] as const

  const [pickedRoleId, setPickedRoleId] = useState('')
  const [unsaved, setUnsaved] = useState<Unsaved | null>(null)
  const [animateKey, setAnimateKey] = useState(0)
  const [actionError, setActionError] = useState<string | null>(null)
  const [staleMessage, setStaleMessage] = useState<string | null>(null)
  const [saveNotice, setSaveNotice] = useState<string | null>(null)

  const rolesQuery = useQuery({
    queryKey: rolesKey,
    queryFn: () => menuRightsService.getRoles(context),
    enabled: ready,
    staleTime: 5 * 60 * 1000,
  })

  const roles = useMemo(() => rolesQuery.data?.data ?? [], [rolesQuery.data])
  const rolesFailure =
    roles.length === 0 && rolesQuery.isError ? describeRolesFailure(errorStatus(rolesQuery.error), rolesQuery.error?.message) : null
  const { refetch: refetchRoles } = rolesQuery
  const retryRoles = useCallback(() => {
    void refetchRoles()
  }, [refetchRoles])

  // The selected role is the one the person picked for as long as it is in the list, and the first role otherwise: on first load, and when the picked one has been deleted.
  const activeRoleId = roles.some((role) => String(role.id) === pickedRoleId)
    ? pickedRoleId
    : roles.length > 0
      ? String(roles[0].id)
      : ''

  // A save or a reload that comes back after the person has moved to another role must not touch that role's state, and its closure only knows the role it started on.
  const activeRoleIdRef = useRef('')
  useEffect(() => {
    activeRoleIdRef.current = activeRoleId
  }, [activeRoleId])

  const selectRole = useCallback(
    (roleId: string) => {
      if (roleId === activeRoleId) return
      setPickedRoleId(roleId)
      setUnsaved(null)
      setActionError(null)
      setStaleMessage(null)
      setAnimateKey((previous) => previous + 1)
    },
    [activeRoleId],
  )

  const rightsQuery = useQuery({
    queryKey: [...rightsKeyBase, activeRoleId],
    queryFn: () => menuRightsService.getRights(context, activeRoleId),
    enabled: ready && Boolean(activeRoleId),
    staleTime: 60 * 1000,
  })

  const rights = rightsQuery.data
  const serverTree = useMemo(() => (rights ? toPermissionTree(rights.data ?? []) : null), [rights])
  const readRevision = rights?.revision ?? null

  const editing = unsaved && unsaved.roleId === activeRoleId ? unsaved : null
  const permissions = editing ? editing.tree : (serverTree ?? EMPTY_TREE)

  // Unknown until the roles have loaded; after that, a missing flag is read as "yes" so a server that predates it behaves as it always did (the server refuses a non-administrator's write either way).
  const canManage = Boolean(rolesQuery.data) && rolesQuery.data?.can_manage !== false && rights?.can_manage !== false

  const change = useCallback(
    (edit: (tree: PermissionNode[]) => PermissionNode[]) => {
      if (!canManage) return
      setUnsaved((previous) => {
        const current = previous && previous.roleId === activeRoleId ? previous : null
        const base = current ? current.tree : serverTree
        if (!base) return previous
        return { roleId: activeRoleId, tree: edit(base), revision: current ? current.revision : readRevision }
      })
    },
    [activeRoleId, canManage, readRevision, serverTree],
  )

  const toggleAction = useCallback(
    (nodeId: string, action: ActionKey, value: boolean) => change((tree) => applyAction(tree, nodeId, action, value)),
    [change],
  )
  const toggleNodeAll = useCallback(
    (nodeId: string, value: boolean) => change((tree) => applyNodeAll(tree, nodeId, value)),
    [change],
  )
  const toggleModuleColumn = useCallback(
    (moduleId: string, action: ActionKey, value: boolean) =>
      change((tree) => applyModuleColumn(tree, moduleId, action, value)),
    [change],
  )

  const saveMutation = useMutation({
    mutationFn: (vars: SaveVariables) =>
      menuRightsService.saveRights(context, vars.roleId, toRightsPayload(vars.tree), vars.revision),
    onSuccess: (response, vars) => {
      if (Number(response.status_code) !== 1) {
        if (activeRoleIdRef.current === vars.roleId) setActionError(response.message || 'Failed to save permissions')
        return
      }

      const revision = response.data?.revision ?? null
      // The server now holds the tree that was sent. Say so in the cache before the refetch below confirms it, so the matrix does not flash back to the rights it had before the save.
      queryClient.setQueryData<MenuRightsResponse>([...rightsKeyBase, vars.roleId], (old) =>
        old ? { ...old, data: withFlagsFrom(old.data ?? [], vars.tree), revision: revision ?? old.revision } : old,
      )
      setUnsaved((previous) => {
        if (!previous || previous.roleId !== vars.roleId) return previous
        // Edits made while the request was in flight stay unsaved, on top of the revision this save produced.
        return previous.tree === vars.tree ? null : { ...previous, revision: revision ?? previous.revision }
      })
      if (activeRoleIdRef.current === vars.roleId) {
        setActionError(null)
        setStaleMessage(null)
      }
      setSaveNotice(saveNoticeText(response.data?.normalized))

      clearSidebarCache()
      queryClient.invalidateQueries({ queryKey: ['role-permissions', 'rights'] })
      queryClient.invalidateQueries({ queryKey: ['role-permissions', 'roles'] })
      queryClient.invalidateQueries({ queryKey: ['sidebar-navigation-v3'] })
      queryClient.invalidateQueries({ queryKey: ['sidebar-navigation'] })
      queryClient.refetchQueries({ queryKey: ['sidebar-navigation-v3'] })
      queryClient.invalidateQueries({ queryKey: ['platform-services-access'] })
      // The screens a role may open are what was just saved: the shell's "no access" answer (hooks/use-screen-access.ts) is read again, not kept for its minute.
      queryClient.invalidateQueries({ queryKey: ['screen-access'] })
    },
    onError: (error, vars) => {
      if (activeRoleIdRef.current !== vars.roleId) return
      // 409: somebody saved this role after it was opened. Anything else (the Administrator role must keep this screen, not an administrator, the network) is shown as it is, with the edits kept.
      if (errorStatus(error) === 409) {
        setActionError(null)
        setStaleMessage(errorMessage(error, STALE_FALLBACK))
        return
      }
      setActionError(errorMessage(error, 'Failed to save permissions'))
    },
  })

  const { mutate: runSave, isPending: saving } = saveMutation

  const save = useCallback(() => {
    if (!canManage || !editing || saving) return
    setActionError(null)
    setStaleMessage(null)
    runSave({ roleId: activeRoleId, tree: editing.tree, revision: editing.revision })
  }, [activeRoleId, canManage, editing, runSave, saving])

  const discardChanges = useCallback(() => {
    setUnsaved(null)
    setActionError(null)
    setStaleMessage(null)
  }, [])

  const { refetch: refetchRights } = rightsQuery

  const reloadRole = useCallback(async () => {
    const roleId = activeRoleIdRef.current
    if (!roleId) return
    const result = await refetchRights()
    if (activeRoleIdRef.current !== roleId) return
    if (result.isError || !result.data) {
      setActionError(errorMessage(result.error, 'Could not reload this role'))
      return
    }
    setUnsaved(null)
    setStaleMessage(null)
    setActionError(null)
    setAnimateKey((previous) => previous + 1)
  }, [refetchRights])

  const dismissSaveNotice = useCallback(() => setSaveNotice(null), [])

  const createRole = useCallback(
    async (role: { name: string; description?: string }): Promise<RoleActionResult<RoleProfile>> => {
      try {
        const response = await menuRightsService.createRole(context, role)
        if (Number(response.status_code) !== 1) return { ok: false, message: response.message || 'Failed to create role' }
        // The new role has to be in the list before it can be the selected one, or the selection would fall back to the first role.
        await queryClient.invalidateQueries({ queryKey: ['role-permissions', 'roles'] })
        selectRole(String(response.data.id))
        return { ok: true, data: response.data }
      } catch (error) {
        return { ok: false, message: errorMessage(error, 'Failed to create role') }
      }
    },
    [context, queryClient, selectRole],
  )

  const updateRole = useCallback(
    async (roleId: number, changes: RoleChanges): Promise<RoleActionResult> => {
      try {
        const response = await menuRightsService.updateRole(context, roleId, changes)
        if (Number(response.status_code) !== 1) return { ok: false, message: response.message || 'Failed to update role' }
        await queryClient.invalidateQueries({ queryKey: ['role-permissions', 'roles'] })
        return { ok: true, data: undefined }
      } catch (error) {
        return { ok: false, message: errorMessage(error, 'Failed to update role') }
      }
    },
    [context, queryClient],
  )

  const deleteRole = useCallback(
    async (roleId: number): Promise<RoleActionResult> => {
      try {
        const response = await menuRightsService.deleteRole(context, roleId)
        if (Number(response.status_code) !== 1) return { ok: false, message: response.message || 'Failed to delete role' }
        if (String(roleId) === activeRoleIdRef.current) {
          const next = roles.find((role) => role.id !== roleId)
          selectRole(next ? String(next.id) : '')
        }
        await queryClient.invalidateQueries({ queryKey: ['role-permissions', 'roles'] })
        return { ok: true, data: undefined }
      } catch (error) {
        // A refusal means the numbers on screen were out of date (somebody has just been given the role): show the truth.
        if (errorStatus(error) === 409) void queryClient.invalidateQueries({ queryKey: ['role-permissions', 'roles'] })
        return { ok: false, message: errorMessage(error, 'Failed to delete role') }
      }
    },
    [context, queryClient, roles, selectRole],
  )

  const queryError =
    (rolesQuery.error instanceof Error ? rolesQuery.error.message : null) ??
    (rightsQuery.error instanceof Error ? rightsQuery.error.message : null)

  return {
    roles,
    rolesLoading: ready && rolesQuery.isLoading,
    rolesFailure,
    retryRoles,
    activeRoleId,
    activeRole: roles.find((role) => String(role.id) === activeRoleId),
    setActiveRoleId: selectRole,
    canManage,

    permissions,
    permissionsLoading: Boolean(activeRoleId) && rightsQuery.isLoading,
    error: actionError ?? queryError ?? (ready ? null : 'Sign in to manage role permissions'),
    staleMessage,

    hasChanges: editing !== null,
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
  }
}
