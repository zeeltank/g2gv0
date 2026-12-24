'use client'

/**
 * The Help Guide reads, shared by the central screen, the in-module sheet and the Document Library.
 *
 * ── ONE CACHE, SCOPED TO THE PERSON ─────────────────────────────────────────
 *
 * Every read is keyed by the organisation and the profile as well as by what was asked, the same way
 * `usePlatformServicesAccess` is, so signing in as somebody else never shows the previous person's guides. The sheet, the screen and the
 * Document Library's dialogs ask the same question in the same words (`HELP_LIST_ALL`), so they share one request.
 *
 * ── HOW A SCREEN LEARNS WHAT THE PERSON MAY DO ──────────────────────────────
 *
 * From the list answer itself: `can_add`, `can_edit` and `is_master` (contract 4). The access answer carries Help's VIEW right only. `/insights` is read
 * for the authors' Insights section and for nothing else, and only by a person whose list answer says `can_edit`, so a reader is never sent to an
 * endpoint that will refuse them.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'

import { useAuth } from '@/components/auth/gtg-auth'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { PlatformApiError } from '@/lib/platform/client'
import { fetchGuideFile, fetchGuides, fetchInsights } from '@/services/help-guides'
import type { HelpInsights, HelpListParams, HelpListResponse } from '@/services/help-guides'

const FIVE_MINUTES = 5 * 60 * 1000

/** The person the cache belongs to. Stable while nothing about them changes (see `getLaravelContext`). */
function usePersonKey() {
  const { user } = useAuth()
  const context = getLaravelContext(user)

  return { ready: isLaravelContextReady(context), key: [context.token, context.subInstituteId, context.profileId] as const }
}

export const HELP_GUIDES_KEY = 'help-guides'

export function useHelpGuides(params: HelpListParams, options: { enabled?: boolean } = {}) {
  const person = usePersonKey()

  return useQuery<HelpListResponse, Error>({
    queryKey: [HELP_GUIDES_KEY, 'list', ...person.key, params],
    queryFn: () => fetchGuides(params),
    enabled: person.ready && (options.enabled ?? true),
    staleTime: 60 * 1000,
    // A list that was on screen stays on screen while the next one loads: typing in the search box must not blank the page.
    placeholderData: (previous) => previous,
    retry: (count, error) => !(error instanceof PlatformApiError && [401, 403, 404].includes(error.status)) && count < 1,
  })
}

/** True when the failure is the server saying "you may not" (403), for which reading again cannot help. */
export function isDenied(error: unknown): boolean {
  return error instanceof PlatformApiError && error.status === 403
}

export function useHelpInsights(options: { enabled?: boolean } = {}) {
  const person = usePersonKey()

  return useQuery<HelpInsights, Error>({
    queryKey: [HELP_GUIDES_KEY, 'insights', ...person.key],
    queryFn: fetchInsights,
    enabled: person.ready && (options.enabled ?? true),
    staleTime: FIVE_MINUTES,
    retry: false,
  })
}

/** The question every screen asks first: the whole list, with the person's rights beside it. A constant, so the cache key is the same everywhere. */
export const HELP_LIST_ALL: HelpListParams = { limit: 200 }

export interface HelpAuthoring {
  /** Help add: may place a document as a guide. */
  canAdd: boolean
  /** Help edit: may change or remove a placement, and read the insights. */
  canEdit: boolean
  /** Either of the two: the person has something to do with guides beyond reading them. */
  canAuthor: boolean
  /** The master organisation already holds the guides as ordinary documents. */
  isMaster: boolean
  loading: boolean
}

/** What the person may do with guides, read from the list answer (see the note at the top of this file). Anything the answer does not say is false. */
export function useHelpAuthoring(options: { enabled?: boolean } = {}): HelpAuthoring {
  const list = useHelpGuides(HELP_LIST_ALL, options)
  const canAdd = list.data?.can_add === true
  const canEdit = list.data?.can_edit === true

  return { canAdd, canEdit, canAuthor: canAdd || canEdit, isMaster: list.data?.is_master === true, loading: list.isLoading }
}

export interface GuideFileState {
  /** A `blob:` address for the iframe, or null while loading and after a failure. */
  url: string | null
  loading: boolean
  /** The server's own sentence ("That guide is not available"), or null. */
  error: string | null
  /** Read again, for the Retry button. */
  retry: () => void
}

/**
 * One guide's PDF, fetched with the token in a header and handed to the page as a blob, then released when another guide is chosen or the reader leaves.
 *
 * This is the pattern `components/shared/business/document-viewer.tsx` documents (an `<iframe>` sends no Authorization header, so a link would
 * answer 401), applied to the Help endpoint. That component is a dialog bound to the personnel-document endpoint, so its steps are repeated here and not imported.
 */
export function useGuideFile(entryId: number | null): GuideFileState {
  const [url, setUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (entryId === null) return

    let cancelled = false
    let created: string | null = null

    // A new guide starts blank: the previous guide's pages must never sit under the next one's title while it loads.
    queueMicrotask(() => {
      if (cancelled) return
      setUrl(null)
      setError(null)
      setLoading(true)
    })

    fetchGuideFile(entryId)
      .then((blob) => {
        if (cancelled) return
        created = URL.createObjectURL(blob)
        setUrl(created)
      })
      .catch((cause: unknown) => {
        if (cancelled) return
        setError(cause instanceof Error && cause.message ? cause.message : 'That guide could not be opened.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
      // A blob address holds the whole file in memory until it is revoked.
      if (created) URL.revokeObjectURL(created)
    }
  }, [entryId, attempt])

  return useMemo(() => ({ url, loading, error, retry: () => setAttempt((count) => count + 1) }), [url, loading, error])
}

/** Runs `callback` once per distinct `key` while it stays mounted: an "opened" event for each guide a person looks at, not for each render. */
export function useOncePerKey(key: string | null, callback: (key: string) => void) {
  const done = useRef(new Set<string>())
  const latest = useRef(callback)

  useEffect(() => {
    latest.current = callback
  })

  useEffect(() => {
    if (key === null || done.current.has(key)) return

    done.current.add(key)
    latest.current(key)
  }, [key])
}
