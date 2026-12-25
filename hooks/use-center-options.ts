'use client'

import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'

import { useAuth } from '@/hooks/use-auth'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { NO_CENTERS_REASON, centerChoices, type CenterChoice } from '@/lib/talent/center-options'
import { centerService } from '@/services/organization/centers'

const NONE: CenterChoice[] = []

export interface CenterOptionsResult {
  /** The active centers, in the server's order (sort order, then name). */
  centers: CenterChoice[]
  /** False when the organisation has none (or the feature is not installed): the filter is shown disabled with `reason`. */
  available: boolean
  /** Why the filter is disabled; null while loading or when there are centers. */
  reason: string | null
  loading: boolean
  error: boolean
}

/**
 * The organisation's active centers, for the "Center" filters of the Talent screens (dashboard, Mobility, 9-Box).
 *
 * `enabled = false` makes no request at all: the employee's own screens never call it. Reads `GET /api/org-locations?status=1`, which works for any signed-in person of the
 * organisation and is tenant-scoped on the server. Kept for 5 minutes: centers change rarely.
 */
export function useCenterOptions(enabled = true): CenterOptionsResult {
  const { user } = useAuth()
  const context = useMemo(() => getLaravelContext(user), [user])
  const ready = enabled && isLaravelContextReady(context)

  const query = useQuery({
    queryKey: ['org-centers-active', context.subInstituteId],
    queryFn: async () => centerChoices((await centerService.listActive(context)).data),
    enabled: ready,
    staleTime: 5 * 60 * 1000,
  })

  const centers = query.data ?? NONE
  const available = centers.length > 0

  return {
    centers,
    available,
    reason: available || !ready || query.isPending ? null : NO_CENTERS_REASON,
    loading: ready && query.isPending,
    error: query.isError,
  }
}
