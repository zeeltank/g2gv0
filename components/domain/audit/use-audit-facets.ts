'use client'

import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/components/auth/gtg-auth'
import { usePlatformServicesAccess } from '@/hooks/use-platform-services-access'
import { canReadRecordHistory } from '@/lib/audit/format'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { auditService } from '@/services/audit'
import type { AuditFacets } from '@/services/audit'

export interface AuditFacetsState {
  facets: AuditFacets | null
  /** The request finished and failed (a refusal or an outage): the module and action lists stay empty and the rest of the screen works. */
  failed: boolean
  /** The request is still on its way. */
  loading: boolean
}

/**
 * The lists the filters offer (modules and actions this organisation's log really holds), and whether the viewer may export. Read once per person and organisation when
 * `enabled`, and shared: the Audit Log page and every screen that places a history button ask the same question and get one answer.
 *
 * Through react-query, not a bare effect, so two components that ask at the same moment (or React's development double run of an effect) make one call, not two.
 */
export function useAuditFacets(enabled: boolean): AuditFacetsState {
  const { user } = useAuth()
  const context = getLaravelContext(user)
  const ready = isLaravelContextReady(context)

  const query = useQuery({
    queryKey: ['audit-facets', context.token, context.subInstituteId, context.profileId],
    queryFn: () => auditService.facets(),
    enabled: enabled && ready,
    staleTime: 5 * 60 * 1000,
    // A refusal is an answer, not an accident: asking again three times would only make the screen wait.
    retry: false,
  })

  return { facets: query.data ?? null, failed: query.isError, loading: enabled && !query.isError && !query.data }
}

/**
 * May this viewer read the history of a record that is not a person (a role, a department)? The server allows that to the full tier only (administrator, auditor), and says
 * so on `/facets` as `can_export`, which is true for exactly that tier. The Audit right is needed to ask at all.
 *
 * A control that opens such a history is shown only when this says `true`: a viewer who would be answered "not found" never sees the button. While the answer is on its
 * way, and when it cannot be had, the answer is `false`.
 */
export function useCanReadRecordHistory(): { allowed: boolean; loading: boolean } {
  const access = usePlatformServicesAccess()
  const facets = useAuditFacets(access.audit)

  return { allowed: canReadRecordHistory(access.audit, facets.facets?.can_export), loading: access.loading || facets.loading }
}
