'use client'

/**
 * Talent Management -> Offboarding -> an exit case: everything about the doors that close when somebody leaves, in one place. The "two doors" card on top, and under it what is still waiting on
 * the person. The case file mounts this once (offboarding-center.tsx, the Clearance tab); each part has its own four states, so one failing never blanks the other.
 */

import * as React from 'react'
import type { LaravelContext } from '@/lib/laravel-context'
import type { ExitAccessService } from '@/services/talent/exit-access'
import { ExitAccessCard } from './exit-access-card'
import { ExitHandoverList } from './exit-handover-list'

export interface ExitAccessSectionProps {
  context: LaravelContext
  caseId: string | number
  /** Another service, for a test. */
  service?: ExitAccessService
}

export function ExitAccessSection({ context, caseId, service }: ExitAccessSectionProps) {
  // Closing access can change what is waiting (approvals fall to the next approver), so the list reads itself again after the card changed.
  const [changes, setChanges] = React.useState(0)

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <ExitAccessCard context={context} caseId={caseId} service={service} onChanged={() => setChanges((count) => count + 1)} />
      <ExitHandoverList context={context} caseId={caseId} service={service} reloadKey={changes} />
    </div>
  )
}
