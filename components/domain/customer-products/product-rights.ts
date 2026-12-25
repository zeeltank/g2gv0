'use client'

import { useMemo } from 'react'
import { menuRightsFrom, useRawMenu } from '@/components/domain/crm/people/people-rights'
import { CRM_PRODUCTS_ACCESS_LINK } from '@/lib/gtg-navigation'

/**
 * Whether the signed-in person may see (and change) a product's implementation: the Products row of Role & Permissions, which the server enforces on the same
 * calls. The row is no longer drawn in the sidebar, but it is still in the menu answer. Null until the menu is read, or without View.
 */
export function useImplementationAccess(): { canEdit: boolean } | null {
  const { nodes } = useRawMenu()
  return useMemo(() => {
    const rights = menuRightsFrom(nodes, [CRM_PRODUCTS_ACCESS_LINK])
    return rights.view ? { canEdit: rights.edit } : null
  }, [nodes])
}
