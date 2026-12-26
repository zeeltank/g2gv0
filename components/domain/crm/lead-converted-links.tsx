'use client'

/**
 * After a lead is converted, the lead's page links to what the conversion made (chain effort, W2): "Open organization", "Open person", "Open opportunity". A chip is drawn only for a record
 * the lead really made AND a page this person's menu holds for it (no link is drawn rather than a broken one); the person's page goes through `personHref`, the one way to link a person.
 */

import { useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { Building2, Target, User } from 'lucide-react'
import { useSidebarNavigation } from '@/hooks/use-sidebar-navigation'
import { personHref } from '@/lib/org-accounts/links'
import type { Lead } from '@/types/crm'

export interface LeadConvertedLink {
  key: 'organization' | 'person' | 'opportunity'
  label: string
  href: string
}

/** What the sidebar's `resolveAccessLink` answers for a screen the menu does not contain. */
const UNRESOLVED = '/dashboard'

const ORGANISATIONS = ['/module/crm/marketing/organizations', '/module/crm/support/organizations'] as const
const OPPORTUNITIES = '/module/crm/sales/opportunities'

/** The links a converted lead offers, as this person's menu resolves them; none for a lead that was not converted. */
export function useLeadConvertedLinks(lead: Pick<Lead, 'converted' | 'convertedOrganizationId' | 'convertedContactId' | 'convertedOpportunityId'>): LeadConvertedLink[] {
  const { resolveAccessLink } = useSidebarNavigation()

  return useMemo(() => {
    if (!lead.converted) return []
    const links: LeadConvertedLink[] = []

    const organizations = ORGANISATIONS.map((accessLink) => resolveAccessLink(accessLink)).find((path) => path !== UNRESOLVED)
    if (lead.convertedOrganizationId && organizations) links.push({ key: 'organization', label: 'Open organization', href: `${organizations}/${lead.convertedOrganizationId}` })

    if (lead.convertedContactId) {
      const person = personHref({ id: lead.convertedContactId, organizationId: lead.convertedOrganizationId }, 'marketing', resolveAccessLink)
      if (person) links.push({ key: 'person', label: 'Open person', href: person })
    }

    const opportunities = resolveAccessLink(OPPORTUNITIES)
    if (lead.convertedOpportunityId && opportunities !== UNRESOLVED) links.push({ key: 'opportunity', label: 'Open opportunity', href: `${opportunities}/${lead.convertedOpportunityId}` })

    return links
  }, [lead.converted, lead.convertedOrganizationId, lead.convertedContactId, lead.convertedOpportunityId, resolveAccessLink])
}

const ICONS = { organization: Building2, person: User, opportunity: Target } as const

export function LeadConvertedChips({ links }: { links: LeadConvertedLink[] }) {
  const router = useRouter()
  return (
    <span className="flex flex-wrap items-center gap-2" data-lead-open-links>
      {links.map((link) => {
        const Icon = ICONS[link.key]
        return (
          <button
            key={link.key}
            type="button"
            data-lead-open={link.key}
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-muted"
            onClick={() => router.push(link.href)}
          >
            <Icon className="size-3.5 text-muted-foreground" aria-hidden="true" />
            {link.label}
          </button>
        )
      })}
    </span>
  )
}
