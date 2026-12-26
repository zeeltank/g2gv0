'use client'

/**
 * The two Details fields that say where a deal came from (chain effort, W2): "Source lead" (the lead it was converted from) and "Source signal" (the signal that lead, or the deal itself, came
 * from). Each is a link when this person's menu has the page it opens, plain text when it does not, and absent when the deal has no such source. Drawn inside the deal's Details list.
 */

import { useRouter } from 'next/navigation'
import { ReadField } from '@/components/shared/business/shared'
import { useSidebarNavigation } from '@/hooks/use-sidebar-navigation'
import { buildLinks, signalHref } from '@/lib/org-accounts/links'
import type { CrmOpportunity } from '@/types/crm'

const LEADS = '/module/crm/marketing/leads'

export function OpportunitySourceFields({ opportunity }: { opportunity: Pick<CrmOpportunity, 'sourceLead' | 'sourceSignalId' | 'sourceSignalTitle'> }) {
  const router = useRouter()
  const { resolveAccessLink } = useSidebarNavigation()

  const leadsPage = resolveAccessLink(LEADS)
  const lead = opportunity.sourceLead
  const leadLabel = lead ? (lead.leadNo ?? `Lead #${lead.id}`) : null

  const signalTitle = opportunity.sourceSignalTitle ?? null
  const signalPage = signalTitle ? signalHref(buildLinks(resolveAccessLink), signalTitle) : null

  return (
    <>
      {lead && leadLabel && (
        <ReadField
          label="Source lead"
          value={leadsPage !== '/dashboard'
            ? <button type="button" className="text-primary hover:underline" data-source-lead onClick={() => router.push(`${leadsPage}/${lead.id}`)}>{leadLabel}</button>
            : leadLabel}
        />
      )}
      {opportunity.sourceSignalId && (
        <ReadField
          label="Source signal"
          value={signalPage
            ? <button type="button" className="text-primary hover:underline" data-source-signal onClick={() => router.push(signalPage)}>{signalTitle}</button>
            : (signalTitle ?? `Signal #${opportunity.sourceSignalId}`)}
        />
      )}
    </>
  )
}
