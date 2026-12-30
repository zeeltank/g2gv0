'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { listAutomations, type AutomationRow } from '@/lib/platform/automations'
import { errorInfo, type ErrorInfo } from '@/lib/automation/errors'
import { needsClientFilter, toAutomationFilters, type WorkflowFilters } from '@/lib/automation/filters'
import { clockOffset, serverNow } from '@/lib/automation/server-clock'

/** One page is what a person can take in at once. "Needs attention" reads bigger pages, because most of what it reads is thrown away. */
const PAGE = 25
const SCAN_PAGE = 100
/** "Needs attention" keeps reading until it has this many rows to show, or runs out, or has read `SCAN_MAX_PAGES` pages. */
const SCAN_TARGET = 25
const SCAN_MAX_PAGES = 10

export interface WorkflowListState {
  /** `loading` is only the very first read, before there is anything to show. A later read keeps the rows on screen and sets `refreshing`. */
  phase: 'loading' | 'ready' | 'error'
  rows: AutomationRow[]
  /** What the server counts for the filters. Null for "Needs attention", which the server cannot count. */
  total: number | null
  hasMore: boolean
  refreshing: boolean
  loadingMore: boolean
  /** The first read failed and there is nothing to show. */
  error: ErrorInfo | null
  /** A later read failed and what was already there is still shown. */
  moreError: string | null
  /**
   * When the rows were read, on the SERVER's clock: the "now" that "2 hours ago" and "was due" count from. It does not move while the rows stay the same, and it is the server's
   * and not the visitor's computer's (which may be minutes out) because the server's own `now` came with the rows (lib/automation/server-clock.ts).
   */
  readAt: Date
}

const FIRST: WorkflowListState = { phase: 'loading', rows: [], total: null, hasMore: false, refreshing: false, loadingMore: false, error: null, moreError: null, readAt: new Date(0) }

interface Chunk {
  rows: AutomationRow[]
  hasMore: boolean
  total: number | null
  /** The last page of the server that was read, so the next read starts after it. */
  page: number
  /** The server's clock at the last answer. */
  at: Date
}

/** "Now, as the server says it" for an answer that has just arrived: the server's `now` when it sent one, the visitor's clock when it did not. */
function stampOf(serverSays: string | undefined): Date {
  const received = Date.now()

  return serverNow(clockOffset(serverSays, received), received)
}

/**
 * Reads from `firstPage` on.
 *
 * Normally that is one page. For "Needs attention" it is as many as it takes to find a page's worth of rows that need attention: the server cannot filter on "paused or its
 * last run failed", so the rows are filtered here, and a page of 25 workflows may hold none of them while the next holds ten.
 */
async function readChunk(module: string | null, filters: WorkflowFilters, firstPage: number): Promise<Chunk> {
  const scan = needsClientFilter(filters)
  const rows: AutomationRow[] = []
  let page = firstPage
  // The last page actually READ, not the one the loop was about to read: when the loop ends because it read as many pages as it may, `page` is already one ahead, and
  // starting the next read after THAT would skip a page of workflows without a word.
  let lastRead = firstPage - 1
  let hasMore = false
  let total: number | null = null
  let at = stampOf(undefined)

  for (let read = 0; read < (scan ? SCAN_MAX_PAGES : 1); read += 1) {
    const result = await listAutomations(toAutomationFilters(filters, module, page, scan ? SCAN_PAGE : PAGE))
    lastRead = page
    at = stampOf(result.now)
    rows.push(...(scan ? result.rows.filter((row) => row.needs_attention) : result.rows))
    hasMore = result.has_more
    total = scan ? null : result.total
    if (!hasMore || !scan || rows.length >= SCAN_TARGET) break
    page += 1
  }

  return { rows, hasMore, total, page: lastRead, at }
}

/**
 * Reads pages 1 to `lastPage` again, all at once: what a person has on screen after "Show more" a few times, read afresh. An action (Pause, Run now, Archive) and Refresh use
 * this, so the list does not fall back to its first page under the person, and the row they just changed is where the server now puts it.
 */
async function readThrough(module: string | null, filters: WorkflowFilters, lastPage: number): Promise<Chunk> {
  const scan = needsClientFilter(filters)
  const size = scan ? SCAN_PAGE : PAGE
  const pages = await Promise.all(Array.from({ length: lastPage }, (_, index) => listAutomations(toAutomationFilters(filters, module, index + 1, size))))
  const last = pages[pages.length - 1]
  const newest = pages.map((p) => p.now).filter((now): now is string => typeof now === 'string').sort().pop()

  return {
    rows: pages.flatMap((p) => (scan ? p.rows.filter((row) => row.needs_attention) : p.rows)),
    hasMore: last.has_more,
    total: scan ? null : last.total,
    page: lastPage,
    at: stampOf(newest),
  }
}

const withoutRepeats = (rows: AutomationRow[]): AutomationRow[] => {
  const seen = new Set<number>()

  return rows.filter((row) => (seen.has(row.id) ? false : (seen.add(row.id), true)))
}

/**
 * The Workflows list for a module (or for all of them) and a set of filters, a page at a time: "Show more" adds the next page under the rows already there, never replaces
 * them. A change of filters starts again from the first page; an answer that arrives for filters the person has since changed is thrown away, so a slow answer cannot overwrite
 * a fast one.
 *
 * `reload` (Refresh, and what every action calls) reads the SAME pages again: a person who loaded three pages still has three pages after pausing a workflow, with the changed row
 * where the server now puts it, and an open drawer and the sentences said about their actions still have rows to belong to.
 */
export function useWorkflowList(module: string | null, filters: WorkflowFilters) {
  const { q, status, scope, trigger, area, mine } = filters
  const [state, setState] = useState<WorkflowListState>(FIRST)
  const [token, setToken] = useState(0)
  const generation = useRef(0)
  const nextPage = useRef(1)
  const moreInFlight = useRef(false)
  /** The view (module and filters) the rows on screen were read for: the same view read again keeps its depth, another starts from the first page. */
  const shownFor = useRef('')
  const viewKey = JSON.stringify([module, q, status, scope, trigger, area, mine])

  useEffect(() => {
    const mineGeneration = ++generation.current
    const current: WorkflowFilters = { q, status, scope, trigger, area, mine }
    const sameView = shownFor.current === '' || shownFor.current === viewKey
    shownFor.current = viewKey
    const depth = sameView ? Math.max(1, nextPage.current - 1) : 1
    if (!sameView) nextPage.current = 1
    moreInFlight.current = false

    queueMicrotask(async () => {
      if (mineGeneration !== generation.current) return
      setState((s) => ({ ...s, refreshing: true, loadingMore: false, error: null, moreError: null }))
      try {
        const chunk = depth > 1 ? await readThrough(module, current, depth) : await readChunk(module, current, 1)
        if (mineGeneration !== generation.current) return
        nextPage.current = chunk.page + 1
        setState({ phase: 'ready', rows: withoutRepeats(chunk.rows), total: chunk.total, hasMore: chunk.hasMore, refreshing: false, loadingMore: false, error: null, moreError: null, readAt: chunk.at })
      } catch (cause) {
        if (mineGeneration !== generation.current) return
        const info = errorInfo(cause, 'The workflows could not be loaded. Check your connection and try again.')
        setState((s) => (s.rows.length > 0
          ? { ...s, phase: 'ready', refreshing: false, moreError: info.message }
          : { ...FIRST, phase: 'error', error: info }))
      }
    })
  }, [module, q, status, scope, trigger, area, mine, token, viewKey])

  const loadMore = useCallback(async () => {
    if (moreInFlight.current) return
    moreInFlight.current = true
    const mineGeneration = generation.current
    setState((s) => ({ ...s, loadingMore: true, moreError: null }))
    try {
      const chunk = await readChunk(module, { q, status, scope, trigger, area, mine }, nextPage.current)
      if (mineGeneration !== generation.current) return
      nextPage.current = chunk.page + 1
      setState((s) => ({ ...s, rows: withoutRepeats([...s.rows, ...chunk.rows]), total: chunk.total, hasMore: chunk.hasMore, loadingMore: false, readAt: chunk.at }))
    } catch (cause) {
      if (mineGeneration !== generation.current) return
      setState((s) => ({ ...s, loadingMore: false, moreError: errorInfo(cause, 'More workflows could not be loaded. Check your connection and try again.').message }))
    } finally {
      moreInFlight.current = false
    }
  }, [module, q, status, scope, trigger, area, mine])

  const reload = useCallback(() => setToken((value) => value + 1), [])

  // `reloads` counts Refresh and actions only (not a change of filters or "Show more"), for whatever has to follow the list without following the person's filters.
  return { ...state, loadMore, reload, reloads: token }
}
