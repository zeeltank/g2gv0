'use client'

/**
 * The Releases reads and writes, shared by every part of the screen.
 *
 * ── ONE CACHE, SCOPED TO THE PERSON ─────────────────────────────────────────
 *
 * Every read is keyed by the person's token, organisation and profile as well as by what was asked, the same way `usePlatformServicesAccess` and the Help guide reads are, so signing in
 * as somebody else never shows the previous person's releases. That matters more here than anywhere: what a reader may see is decided per profile on the server, and a cache that
 * outlived the sign-in would show one person another's lines.
 *
 * ── NOTHING IS GUESSED AFTER A WRITE ────────────────────────────────────────
 *
 * Every write marks everything this person has read as old and reads it again before it reports back, so what the screen shows afterwards is what the server holds, not what the form
 * thought it sent. The answer of a write is not the place to take the new state from.
 */

import { useMemo } from 'react'
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { useAuth } from '@/components/auth/gtg-auth'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { PlatformApiError } from '@/lib/platform/client'
import {
  changeStatus,
  createRelease,
  deleteRelease,
  fetchDoc,
  fetchModules,
  fetchRelease,
  fetchReleaseForEdit,
  fetchReleases,
  fetchSummary,
  searchReleases,
  updateRelease,
} from '@/services/releases/api'
import type { CreateReleaseInput, ReleaseListParams, ReleaseStatus, UpdateReleaseInput } from '@/services/releases/types'

export const RELEASES_KEY = 'releases'

const MINUTE = 60 * 1000

/** The person the cache belongs to. Stable while nothing about them changes (see `getLaravelContext`). */
function usePersonKey() {
  const { user } = useAuth()
  const context = getLaravelContext(user)

  return { ready: isLaravelContextReady(context), key: [context.token, context.subInstituteId, context.profileId] as const }
}

/** A refusal that reading again cannot change (not signed in, not allowed, not there) is not tried twice; anything else is tried once more. */
const retryOnce = (count: number, error: Error): boolean => !(error instanceof PlatformApiError && [401, 403, 404].includes(error.status)) && count < 1

export function useReleaseSummary() {
  const person = usePersonKey()

  return useQuery({
    queryKey: [RELEASES_KEY, ...person.key, 'summary'],
    queryFn: fetchSummary,
    enabled: person.ready,
    staleTime: MINUTE,
    retry: retryOnce,
  })
}

/**
 * The releases the person may see, as one list that grows by a page when asked: a hundred at a time, newest rows first. Platform owners also get drafts and withdrawn releases
 * (the server's default is all); readers always get published and upcoming, so the screen asks for no status at all.
 */
export function useReleaseList(status?: ReleaseListParams['status'], enabled = true) {
  const person = usePersonKey()

  const query = useInfiniteQuery({
    queryKey: [RELEASES_KEY, ...person.key, 'list', status ?? 'default'],
    queryFn: ({ pageParam }) => fetchReleases({ status, page: pageParam, per_page: 100 }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.has_more ? last.page + 1 : undefined),
    enabled: person.ready && enabled,
    staleTime: MINUTE,
    retry: retryOnce,
  })

  const rows = useMemo(() => query.data?.pages.flatMap((page) => page.rows) ?? [], [query.data])

  return { ...query, rows, total: query.data?.pages[0]?.total ?? 0 }
}

/** One release with its lines and the list of its docs. */
export function useRelease(version: string | null, enabled = true) {
  const person = usePersonKey()

  return useQuery({
    queryKey: [RELEASES_KEY, ...person.key, 'detail', version],
    queryFn: () => fetchRelease(version as string),
    enabled: person.ready && enabled && version !== null,
    staleTime: MINUTE,
    retry: retryOnce,
  })
}

/** The same for the editor: the body of every doc comes with it. Platform owners only. */
export function useReleaseForEdit(version: string | null, enabled = true) {
  const person = usePersonKey()

  return useQuery({
    queryKey: [RELEASES_KEY, ...person.key, 'edit', version],
    queryFn: () => fetchReleaseForEdit(version as string),
    enabled: person.ready && enabled && version !== null,
    // The form is filled from this and then edited: it must not be replaced under the person's hands by a read that happens when the window is focused again. It is also not kept
    // after the editor closes, so opening the editor again always reads what the server holds now (and a stale revision is not carried into a second session of editing).
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    retry: retryOnce,
  })
}

export function useReleaseDoc(version: string | null, slug: string | null, enabled = true) {
  const person = usePersonKey()

  return useQuery({
    queryKey: [RELEASES_KEY, ...person.key, 'doc', version, slug],
    queryFn: () => fetchDoc(version as string, slug as string),
    enabled: person.ready && enabled && version !== null && slug !== null,
    staleTime: 5 * MINUTE,
    retry: retryOnce,
  })
}

/** What the module filter of the editor offers. Platform owners only: a reader never asks. */
export function useReleaseModules(enabled = true) {
  const person = usePersonKey()

  return useQuery({
    queryKey: [RELEASES_KEY, ...person.key, 'modules'],
    queryFn: fetchModules,
    enabled: person.ready && enabled,
    staleTime: 5 * MINUTE,
    retry: retryOnce,
  })
}

export const SEARCH_MIN = 2
export const SEARCH_MAX = 80

/**
 * Search over lines and docs. It asks only for a query of the length the server accepts. While the next question is out it keeps the last answer on hand (`placeholderData`), and says so
 * (`isPlaceholderData`): that answer belongs to other words, and the search dialog shows hits only once the question for what is typed now has been answered.
 */
export function useReleaseSearch(query: string, version: string | null, enabled = true) {
  const person = usePersonKey()
  const q = query.trim()

  return useQuery({
    queryKey: [RELEASES_KEY, ...person.key, 'search', q, version ?? ''],
    queryFn: () => searchReleases(q, version ?? undefined),
    enabled: person.ready && enabled && q.length >= SEARCH_MIN && q.length <= SEARCH_MAX,
    staleTime: 30 * 1000,
    placeholderData: (previous) => previous,
    retry: retryOnce,
  })
}

/**
 * The writes of a platform owner. Each one marks everything this person has read as old and reads it again (the list, the summary, the release itself) before it settles, so the
 * caller can act on the next screen state. Nothing shows as saved until the server has said so.
 */
export function useReleaseWrites() {
  const client = useQueryClient()
  const person = usePersonKey()

  const reread = () => client.invalidateQueries({ queryKey: [RELEASES_KEY, ...person.key] })

  const create = useMutation({ mutationFn: (input: CreateReleaseInput) => createRelease(input), onSuccess: reread })

  const save = useMutation({ mutationFn: (args: { id: number; input: UpdateReleaseInput }) => updateRelease(args.id, args.input), onSuccess: reread })

  const move = useMutation({ mutationFn: (args: { id: number; to: ReleaseStatus; reason?: string; rev?: number }) => changeStatus(args.id, args.to, args.reason, args.rev), onSuccess: reread })

  const remove = useMutation({
    mutationFn: (args: { id: number; version: string }) => deleteRelease(args.id),
    onSuccess: async (_, args) => {
      // The draft is gone: reading it again would only answer 404, so it is forgotten before everything else is read.
      client.removeQueries({ queryKey: [RELEASES_KEY, ...person.key, 'detail', args.version] })
      client.removeQueries({ queryKey: [RELEASES_KEY, ...person.key, 'edit', args.version] })
      await reread()
    },
  })

  return { create, save, move, remove }
}
