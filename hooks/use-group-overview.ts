'use client'

import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/components/auth/gtg-auth'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { ApiError } from '@/services/core'
import { groupService } from '@/services/group'

/**
 * Every institute in the group side by side, plus the group totals.
 *
 * The key carries the token AND the institute, like `useGroupMe`: entering a branch is a new
 * token and a new institute, so the page starts a fresh answer rather than serving the one
 * fetched before the switch. (The server answers the same group view from the parent and from
 * inside a branch - the key just keeps a stale copy from outliving the session it came from.)
 *
 * Two minutes is long enough that moving between pages does not refetch a figure that changes
 * by the day, and short enough that Retry on a failed load is not served from cache.
 *
 * A 404 is the answer for somebody who is not a group admin, not a hiccup - retrying it only
 * delays the "this page is for group administrators" message.
 */
export function useGroupOverview() {
  const { user } = useAuth()
  const context = getLaravelContext(user)

  return useQuery({
    queryKey: ['group-overview', context.token, context.subInstituteId],
    queryFn: () => groupService.overview(),
    enabled: isLaravelContextReady(context),
    staleTime: 2 * 60_000,
    retry: (failureCount, error) =>
      !(error instanceof ApiError && [401, 403, 404, 422].includes(error.status)) && failureCount < 1,
  })
}
