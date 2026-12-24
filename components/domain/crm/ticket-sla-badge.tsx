/**
 * Sales & Marketing gap-closure, Wave 4 - shared SLA status badge, used by
 * both the Tickets list and the ticket detail page so the two can never
 * show different wording/colors for the same `slaStatus` value.
 *
 * Wave 6 adds the optional `escalatedAt` - same sharing rationale: a
 * breached ticket that has already been escalated must read the same way
 * everywhere it shows up, not just on the detail page.
 */

import { StatusBadge } from '@/components/ui/status-badge'
import type { CrmTicket } from '@/types/crm'

const LABEL: Record<CrmTicket['slaStatus'], string> = {
  no_policy: 'No SLA', within_sla: 'On Track', breached: 'SLA Breached', met: 'SLA Met',
}

const VARIANT: Record<CrmTicket['slaStatus'], 'default' | 'success' | 'warning' | 'error'> = {
  no_policy: 'default', within_sla: 'success', breached: 'error', met: 'success',
}

export function TicketSlaBadge({ status, dueAt, escalatedAt }: { status: CrmTicket['slaStatus']; dueAt: string | null; escalatedAt?: string | null }) {
  const escalated = status === 'breached' && !!escalatedAt
  const title = [dueAt ? `Due ${dueAt}` : null, escalated ? `Escalated ${escalatedAt}` : null].filter(Boolean).join(' · ') || undefined

  return (
    <StatusBadge variant={VARIANT[status]} title={title}>
      {LABEL[status]}{escalated ? ' · Escalated' : ''}
    </StatusBadge>
  )
}

/**
 * Master Setup B9 (24 Dec 2026) - the time to FINISH a ticket, shown under the reply badge above on the list and as its own field on the ticket page. Only a badge and a "Finish by"
 * line: nobody is told anything because of it. A priority with no finish hours (`no_target`) and a back end that does not send the status at all print NOTHING, so those tickets
 * look exactly as they did before.
 */
type FinishWord = 'within' | 'met' | 'breached'

const FINISH_LABEL: Record<FinishWord, string> = {
  within: 'On track to finish', met: 'Finished on time', breached: 'Late to finish',
}

const FINISH_VARIANT: Record<FinishWord, 'success' | 'error'> = {
  within: 'success', met: 'success', breached: 'error',
}

/** True when the ticket's priority has a finish time - the only case in which anything about it is printed. A missing status (a back end that is not updated yet) means no finish time. */
export function hasFinishTarget(status: CrmTicket['slaResolutionStatus']): status is FinishWord {
  return status === 'within' || status === 'met' || status === 'breached'
}

/** The one wording of the finish hours, for the ticket page and the SLA policies screen: "8 hours to finish", "1 hour to finish". */
export function finishHoursText(hours: number): string {
  return `${hours} hour${hours === 1 ? '' : 's'} to finish`
}

export function TicketFinishBadge({ status, dueAt }: { status?: CrmTicket['slaResolutionStatus']; dueAt?: string | null }) {
  if (!hasFinishTarget(status)) return null

  return (
    <StatusBadge variant={FINISH_VARIANT[status]} title={dueAt ? `Finish by ${dueAt}` : undefined}>
      {FINISH_LABEL[status]}
    </StatusBadge>
  )
}
