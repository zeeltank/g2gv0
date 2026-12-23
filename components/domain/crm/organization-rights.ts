'use client'

import { useMemo } from 'react'
import { menuRightsFrom, useRawMenu, type PeopleRights } from './people/people-rights'

/**
 * The rights the person holds on the Organizations menu rows: the server sends `can_view`, `can_add`, `can_edit` and `can_delete` on every row of `ajax_sidebar_menu_g2g`,
 * the same rows its `platformright:/module/crm/marketing/organizations|/module/crm/support/organizations` middleware enforces on every write (the project connection
 * included: it asks for `edit`). Either row grants, so the rights are the union of the two. A row without the flags (an older server) grants view only; the server still
 * answers 403 to a write it does not allow.
 */
export const ORGANIZATION_ACCESS_LINKS: readonly string[] = ['/module/crm/marketing/organizations', '/module/crm/support/organizations']

export type OrganizationRights = PeopleRights

/** The rights the raw menu answer gives on the Organizations rows. Pure. */
export function organizationRightsFrom(nodes: Parameters<typeof menuRightsFrom>[0]): OrganizationRights {
  return menuRightsFrom(nodes, ORGANIZATION_ACCESS_LINKS)
}

/** The signed-in person's rights on organizations (no request of its own: the menu is the one the shell already holds). */
export function useOrganizationRights(): OrganizationRights & { loading: boolean } {
  const { nodes, loading } = useRawMenu()
  const rights = useMemo(() => organizationRightsFrom(nodes), [nodes])
  return { ...rights, loading }
}
