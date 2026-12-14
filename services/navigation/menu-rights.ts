/**
 * Menu rights service
 * Backs the Role & Permissions screen: the complete tblmenumaster_g2g tree
 * (levels 1, 2 and 3) stamped with one profile's rights, the roles that can be
 * edited, and the save call that rewrites tblgroupwise_rights_g2g.
 *
 * Deliberately NOT the sidebar endpoint: ajax_sidebar_menu_g2g hides anything
 * the profile cannot view, which is exactly the rows an admin needs to see
 * unticked here.
 *
 * Who may do what is the server's call and the screen only mirrors it: any role
 * holding View on the screen may READ (and is told `can_manage: false`), while
 * save / create / update / delete are administrator-only and answer 403 to
 * anyone else.
 */

import { webClient } from '@/services/core'
import type { LaravelContext } from '@/lib/laravel-context'
import { withLaravelParams } from '@/lib/laravel-context'

/** Laravel returns rights as 0/1 ints, one column per action. */
export interface MenuRightFlags {
  can_view: number
  can_add: number
  can_edit: number
  can_delete: number
  dashboard_right: number
  is_mobile: number
}

export interface MenuRightsSubmenuNode extends MenuRightFlags {
  id: number
  label: string
  icon: string | null
  access_link: string | null
  page_type: string | null
  sort_order: number
  /**
   * Screens beneath this one. The menu table is as deep as it is (the CRM branch of one organisation is four levels:
   * module > menu > menu > screen), and the server sends `submenus` on every row at every depth, empty on a leaf. Absent only in a hand-made payload.
   */
  submenus?: MenuRightsSubmenuNode[]
}

export interface MenuRightsMenuNode extends MenuRightsSubmenuNode {
  submenus: MenuRightsSubmenuNode[]
}

export interface MenuRightsModuleNode extends MenuRightsSubmenuNode {
  menus: MenuRightsMenuNode[]
}

/** The role a rights read was for, as the server describes it. */
export interface RightsProfile {
  id: number
  name: string
  protected: boolean
  is_administrator: boolean
}

export interface MenuRightsResponse {
  status_code: number
  message: string
  data: MenuRightsModuleNode[]
  /**
   * A fingerprint of everything this role holds. A save sends back the one it was
   * built on, and the server refuses it (409) if the role has changed since.
   */
  revision?: string
  /** False for a reader who may look at the screen but not change it. */
  can_manage?: boolean
  profile?: RightsProfile
}

/** A row of tbluserprofilemaster - "role" in the UI, "profile" in Laravel. */
export interface RoleProfile {
  id: number
  name: string
  description: string | null
  sort_order: number | null
  /** Active people on the role. */
  user_count: number
  /** Everyone not deleted, active or not. This is what decides whether the role can be deleted. */
  member_count: number
  /** Menu rows the role holds View on. */
  granted_screens: number
  /** A built-in role: it cannot be renamed or deleted (its description can change). */
  protected: boolean
  is_administrator: boolean
}

export interface RoleProfilesResponse {
  status_code: number
  message: string
  data: RoleProfile[]
  can_manage?: boolean
}

export interface MenuRightPayload extends MenuRightFlags {
  menu_id: number
}

export interface SaveRightsResponse {
  status_code: number
  message: string
  data?: {
    saved: number
    /** Rows that were given View because one of their actions needs it. */
    normalized?: number
    /** Rows the matrix does not list, which a save leaves alone. */
    kept_unlisted?: number
    /** The role's revision after this save. */
    revision?: string
  }
}

export interface CreateRoleResponse {
  status_code: number
  message: string
  data: RoleProfile
}

export interface UpdateRoleResponse {
  status_code: number
  message: string
  data: Pick<RoleProfile, 'id' | 'name' | 'description' | 'protected'>
}

export interface DeleteRoleResponse {
  status_code: number
  message: string
}

/** What a rename or re-describe may carry. A field that is left out is left as it is. */
export interface RoleChanges {
  name?: string
  description?: string
}

/**
 * The HTTP status of a failed request, or null for one that never got an answer
 * (offline) or that is not a request error at all.
 *
 * The transport (ApiError) keeps the server's `message` and the status and drops
 * the rest of the body - `code`, `revision`, `member_count` - so a caller cannot
 * read `code`. The statuses are enough, because each endpoint ties one meaning
 * to each: on a save 409 is a stale revision and 422 is "the Administrator role
 * must keep this screen"; on a delete 409 is a built-in or an occupied role.
 */
export function errorStatus(error: unknown): number | null {
  if (!error || typeof error !== 'object' || !('status' in error)) return null
  const status = Number((error as { status: unknown }).status)
  return Number.isFinite(status) ? status : null
}

/** The server's own sentence for a failed request (ApiError.message), or `fallback` when there is none. */
export function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}

export const menuRightsService = {
  getRoles: (context: LaravelContext) =>
    webClient.get<RoleProfilesResponse>('/user/ajax_user_profiles_g2g', withLaravelParams(context)),

  /** `profileId` is the role being edited, which is not the caller's own profile. */
  getRights: (context: LaravelContext, profileId: string) =>
    webClient.get<MenuRightsResponse>(
      '/user/ajax_groupwiserights_g2g',
      withLaravelParams(context, { profile_id: profileId }),
    ),

  /**
   * Replaces the role's rights with `rights`. `revision` is the one the matrix was
   * read at: leave it out and the server saves without checking, so the screen
   * always sends it when it has one.
   */
  saveRights: (context: LaravelContext, profileId: string, rights: MenuRightPayload[], revision?: string | null) =>
    webClient.post<SaveRightsResponse>('/user/save_groupwiserights_g2g', {
      ...withLaravelParams(context, { profile_id: profileId }),
      rights,
      ...(revision ? { revision } : {}),
    }),

  createRole: (context: LaravelContext, role: { name: string; description?: string }) =>
    webClient.post<CreateRoleResponse>('/user/save_user_profile_g2g', {
      ...withLaravelParams(context),
      name: role.name,
      description: role.description ?? '',
    }),

  updateRole: (context: LaravelContext, roleId: number, changes: RoleChanges) =>
    webClient.put<UpdateRoleResponse>(`/user/update_user_profile_g2g/${roleId}`, {
      ...withLaravelParams(context),
      ...changes,
    }),

  deleteRole: (context: LaravelContext, roleId: number) =>
    webClient.delete<DeleteRoleResponse>(`/user/delete_user_profile_g2g/${roleId}`, withLaravelParams(context)),
}
