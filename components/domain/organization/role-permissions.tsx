'use client'

import { useRolePermissions } from '@/hooks/use-role-permissions'
import { RolePermissionsView } from './role-permissions-view'

/**
 * Role & Permissions.
 *
 * The matrix is the live tblmenumaster_g2g tree - the same Modules -> Menus ->
 * Submenus rows the sidebar is built from - so ticking View here is what makes
 * a screen appear in that role's navigation.
 *
 * This is only the join between the hook and the screen: everything on the page is drawn by
 * RolePermissionsView from what the hook returns, so it can be rendered from a fixture.
 */
export function RolePermissions() {
  const state = useRolePermissions()
  return <RolePermissionsView {...state} />
}
