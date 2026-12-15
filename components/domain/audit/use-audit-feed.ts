'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { auditService } from '@/services/audit'
import type { AuditEntry, AuditQueryParams, AuditSource } from '@/services/audit'
import { describeAuditError } from '@/lib/audit/format'

/** A record's history that the server answers "not found" is one the viewer may not read: say that, not "that entry". */
const HISTORY_NOT_AVAILABLE = 'You may not read the history of this record.'

function describeFeedError(source: AuditSource, cause: unknown): string {
  return describeAuditError(cause, undefined, source.kind === 'history' ? HISTORY_NOT_AVAILABLE : undefined)
}

interface FeedState {
  /** The request this state answers. `''` before the first answer. */
  key: string
  entries: AuditEntry[]
  nextCursor: string | null
  error: string | null
}

export interface AuditFeed {
  /** The list this feed reads: the drawer opens a row from the endpoint that matches it. */
  source: AuditSource
  entries: AuditEntry[]
  /** A request is in flight: the first one, a change of filters, or a refresh. */
  loading: boolean
  /** Nothing has answered yet, so there is nothing to show but a skeleton. */
  firstLoad: boolean
  error: string | null
  hasMore: boolean
  loadingMore: boolean
  moreError: string | null
  loadMore: () => void
  reload: () => void
}

/**
 * One list of audit entries: the first page, "Show more", and a reload.
 *
 * ── WHY THE LOADING FLAG IS DERIVED, NOT SET ────────────────────────────────
 *
 * A request is identified by its key (the source, the parameters, and a reload counter). The state remembers which key it last answered, and `loading` is simply "the
 * key I want is not the key I have". Nothing sets a loading flag synchronously inside the effect, and an answer that arrives after the filters moved on is dropped by
 * the cancelled flag, so a slow request can never overwrite a newer one.
 *
 * The rows of the previous answer stay on screen while the next one loads: a filter change should not blank the page, and a refresh should not make the list jump.
 *
 * ── CURSORS ─────────────────────────────────────────────────────────────────
 *
 * There is no page number and no total. The server answers `next_cursor`, null on the last page, and "Show more" sends it back unchanged.
 */
export function useAuditFeed(source: AuditSource, params: AuditQueryParams, enabled = true): AuditFeed {
  const [reloadToken, setReloadToken] = useState(0)
  const key = JSON.stringify({ source, params })
  const requestKey = `${reloadToken}#${key}`

  const [state, setState] = useState<FeedState>({ key: '', entries: [], nextCursor: null, error: null })
  const [more, setMore] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null })

  // The request this render wants, readable from a promise callback that outlives the render.
  const wanted = useRef(requestKey)

  useEffect(() => {
    wanted.current = requestKey
  }, [requestKey])

  useEffect(() => {
    if (!enabled) return

    let cancelled = false
    const request = JSON.parse(key) as { source: AuditSource; params: AuditQueryParams }

    auditService
      .page(request.source, request.params)
      .then((page) => {
        if (cancelled) return
        setState({ key: requestKey, entries: page.entries, nextCursor: page.next_cursor, error: null })
        setMore({ busy: false, error: null })
      })
      .catch((cause: unknown) => {
        if (cancelled) return
        setState({ key: requestKey, entries: [], nextCursor: null, error: describeFeedError(request.source, cause) })
        setMore({ busy: false, error: null })
      })

    return () => {
      cancelled = true
    }
  }, [enabled, key, requestKey])

  const loadMore = useCallback(() => {
    const cursor = state.nextCursor

    if (!cursor || more.busy) return

    const started = wanted.current

    setMore({ busy: true, error: null })

    auditService
      .page(source, { ...params, cursor })
      .then((page) => {
        // The filters moved on while this was loading: its rows belong to a list that is gone.
        if (wanted.current !== started) return

        setState((current) => {
          const known = new Set(current.entries.map((entry) => entry.id))

          return {
            ...current,
            entries: [...current.entries, ...page.entries.filter((entry) => !known.has(entry.id))],
            nextCursor: page.next_cursor,
          }
        })
        setMore({ busy: false, error: null })
      })
      .catch((cause: unknown) => {
        if (wanted.current !== started) return
        setMore({ busy: false, error: describeFeedError(source, cause) })
      })
  }, [more.busy, params, source, state.nextCursor])

  const reload = useCallback(() => setReloadToken((token) => token + 1), [])

  const settled = state.key === requestKey

  return {
    source,
    entries: state.entries,
    loading: enabled && !settled,
    firstLoad: enabled && state.key === '',
    error: settled ? state.error : null,
    hasMore: state.nextCursor !== null,
    loadingMore: more.busy,
    moreError: more.error,
    loadMore,
    reload,
  }
}
