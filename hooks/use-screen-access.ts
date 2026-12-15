'use client'

import { useCallback } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/components/auth/gtg-auth'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { buildDeniedSet, isScreenDenied } from '@/lib/screen-access'
import { screenAccessService } from '@/services/navigation/screen-access'

/**
 * - `loading`: the answer has not come yet (or there is no session to ask with). The shell holds the screen back.
 * - `ready`: the server said which screens the role may not open; `isDenied` reads that list.
 * - `unavailable`: it could not be had (an older server, an error, a body that is not an answer). Nothing is refused: `isDenied` is false for every link.
 */
export type ScreenAccessStatus = 'loading' | 'ready' | 'unavailable'

export interface ScreenAccessResult {
  status: ScreenAccessStatus
  /** True only when the status is `ready` and the server listed this link (compared as the menu writes it: no query string, no trailing slash). */
  isDenied: (link: string | null | undefined) => boolean
}

/** What one call to the server came to. `denied` is null when it could not be had or could not be read. */
interface ScreenAccessAnswer {
  denied: ReadonlySet<string> | null
}

/**
 * Asks the server which screens the signed-in person's role may not open, once a minute at most, for the shell's "no access" screen.
 *
 * ADVICE, NEVER A LOCK. The front end can be deployed before the back end, and a new endpoint can fail while every other one works, so a call that cannot be
 * had must not stop anybody from working: a 401, 403, 404, a server error, a network error, a body that is not JSON or not this shape, and a reply that says it
 * failed all come out as `unavailable`, and the screen opens as it did before this call existed (its own API still answers for it).
 *
 * The failure is an ANSWER here, not a thrown error: it is cached for the minute like any other, so while the endpoint is down a person moving between screens is not
 * sent through a placeholder and a failing request at every step, and the server is not asked again at every step either.
 *
 * Read from the cache, so every screen and the shell share one request. Keyed by token, organisation and role: a different person, or the same person under another
 * role, never reads somebody else's list. The Role & Permissions save invalidates it (hooks/use-role-permissions.ts).
 */
export function useScreenAccess(): ScreenAccessResult {
  const { user } = useAuth()
  // The same object comes back for as long as nothing in the session has changed (lib/laravel-context.ts `stable`), and the key below is built from its strings:
  // nothing here is a fresh object each render, so nothing can refetch in a loop. An unmemoised context in a dependency does that, silently.
  const context = getLaravelContext(user)
  const ready = isLaravelContextReady(context)

  const query = useQuery({
    queryKey: ['screen-access', context.token, context.subInstituteId, context.profileId],
    queryFn: async (): Promise<ScreenAccessAnswer> => {
      try {
        const response = await screenAccessService.get(context)
        // A 200 that says it failed is a refusal in an envelope, not an answer. A body with no status at all is judged by its data.
        if (response?.status_code !== undefined && Number(response.status_code) !== 1) return { denied: null }
        return { denied: buildDeniedSet(response?.data) }
      } catch {
        return { denied: null }
      }
    },
    enabled: ready,
    staleTime: 60 * 1000,
    retry: false,
  })

  const denied = query.data?.denied ?? null
  const isDenied = useCallback((link: string | null | undefined) => isScreenDenied(link, denied), [denied])

  let status: ScreenAccessStatus
  if (query.isError) status = 'unavailable'
  else if (query.data === undefined) status = 'loading'
  else status = query.data.denied === null ? 'unavailable' : 'ready'

  return { status, isDenied }
}
