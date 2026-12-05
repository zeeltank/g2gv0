'use client'

import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/components/auth/gtg-auth'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { groupService } from '@/services/group'

/**
 * Is the signed-in person a group admin, and are they inside a branch right now?
 *
 * Shared by the navbar dropdown and the "viewing as group admin" banner, so both
 * read ONE cached answer instead of asking twice per page.
 *
 * ── A FAILED CHECK HIDES THE FEATURE, NEVER BREAKS THE HEADER ──────────────────
 *
 * Like the platform-owner hint in `gtg-user-menu.tsx`: an error leaves `me` null,
 * which both consumers render as nothing. No retry - a 404 means this server does
 * not know the route yet, and a network hiccup costs a group admin one page load
 * without the dropdown, whereas retrying would delay every header on every page.
 *
 * The key carries the token AND the institute, so entering a branch (a new token,
 * a new institute) starts a fresh answer rather than serving the parent's; the long
 * staleTime is safe for the same reason - the facts only change by switching, which
 * changes the key.
 */
export function useGroupMe() {
  const { user } = useAuth()
  const context = getLaravelContext(user)

  const query = useQuery({
    queryKey: ['group-me', context.token, context.subInstituteId],
    queryFn: () => groupService.me(),
    enabled: isLaravelContextReady(context),
    staleTime: 10 * 60_000,
    retry: false,
  })

  return { me: query.data?.data ?? null, context }
}
