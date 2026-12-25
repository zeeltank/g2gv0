'use client'

import { useSidebarNavigation } from '@/hooks/use-sidebar-navigation'

const SUPPORT_ORGANIZATIONS = '/module/crm/support/organizations'
const MARKETING_ORGANIZATIONS = '/module/crm/marketing/organizations'

/**
 * The address of an organisation's bought product (its Products tab), through whichever Organisations screen the person has: Support first, else Marketing.
 * Null when they have neither, so a row is drawn without a link instead of one that lands on the dashboard.
 */
export function organizationProductHref(resolve: (accessLink: string) => string, organizationId: string, recordId?: string): string | null {
  const base = [SUPPORT_ORGANIZATIONS, MARKETING_ORGANIZATIONS].map(resolve).find((link) => link !== '/dashboard')
  if (!base) return null
  return `${base}/${encodeURIComponent(organizationId)}?tab=products${recordId ? `&product=${encodeURIComponent(recordId)}` : ''}`
}

export function useOrganizationProductHref() {
  const { resolveAccessLink } = useSidebarNavigation()
  return (organizationId: string, recordId?: string) => organizationProductHref(resolveAccessLink, organizationId, recordId)
}
