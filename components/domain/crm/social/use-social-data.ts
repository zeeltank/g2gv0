'use client'

/**
 * Everything the Social Media Publishing workspace reads from the server, in one place.
 *
 * Every read here behaves the same way: it asks again when the question changes (a new month, a new filter), when the window regains focus or the tab becomes visible, and on a
 * timer while the tab is visible, so a post that was published or failed appears without a reload. Only the NEWEST answer may fill the screen: a slow answer to an earlier question
 * is dropped. The previous answer stays on screen while the next one loads, so moving to the next month never blanks the grid.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { isLaravelContextReady, type LaravelContext } from '@/lib/laravel-context'
import { toBootstrap, type SocialBootstrap } from '@/lib/social/workspace-accounts'
import { errorSentence, isAccessDenied } from '@/lib/social/workspace-errors'
import { queryKey } from '@/lib/social/workspace-filters'
import { useMounted } from './social-workspace-browser'
import {
  socialService, type SocialCalendarItem, type SocialCalendarQuery, type SocialCalendarResponse, type SocialPost, type SocialPostQuery, type SocialPostsResponse, type SocialStatus,
} from '@/services/social'
import { socialAgentService, type AgentOptions } from '@/services/social/agent'

interface RequestState<T> {
  data: T | null
  /** An answer to a NEW question is on its way (the previous answer, if any, is still in `data`). */
  loading: boolean
  /** The same question is being asked again in the background. */
  refreshing: boolean
  error: string
  /** The server said this person may not use the screen at all. */
  denied: boolean
}

const MINUTE = 60 * 1000
/** Focus and visibility often fire together; the second one adds nothing. */
const DEBOUNCE_MS = 1000

export function useRefreshingRequest<T>(options: { key: string; enabled: boolean; load: () => Promise<T>; refreshMs: number; paused?: boolean; failure: string }) {
  const { key, enabled, refreshMs, failure } = options
  const [state, setState] = useState<RequestState<T>>({ data: null, loading: false, refreshing: false, error: '', denied: false })
  const sequence = useRef(0)
  const lastStart = useRef(0)
  const loadRef = useRef(options.load)
  const pausedRef = useRef(Boolean(options.paused))
  const enabledRef = useRef(enabled)
  // Refs are only written after a render has been committed, never while one is being computed.
  useEffect(() => {
    loadRef.current = options.load
    pausedRef.current = Boolean(options.paused)
    enabledRef.current = enabled
  })

  const run = useCallback(async (silent: boolean) => {
    const mine = ++sequence.current
    lastStart.current = Date.now()
    setState((current) => (silent ? { ...current, refreshing: true } : { ...current, loading: true, refreshing: false, error: '' }))
    try {
      const data = await loadRef.current()
      if (mine !== sequence.current) return
      setState({ data, loading: false, refreshing: false, error: '', denied: false })
    } catch (reason) {
      if (mine !== sequence.current) return
      setState((current) => ({ ...current, loading: false, refreshing: false, error: errorSentence(reason, failure), denied: isAccessDenied(reason) }))
    }
  }, [failure])

  // A new question (or the first one): ask it now.
  useEffect(() => {
    if (!enabled) return
    queueMicrotask(() => { void run(false) })
  }, [key, enabled, run])

  // The same question again, when the person comes back and on a timer.
  useEffect(() => {
    if (!enabled) return
    const refresh = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
      if (pausedRef.current) return
      if (Date.now() - lastStart.current < DEBOUNCE_MS) return
      void run(true)
    }
    const timer = window.setInterval(refresh, refreshMs)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [enabled, refreshMs, run])

  /** Ask the same question again, quietly. Does nothing while the read is switched off (the view is not on screen). */
  const reload = useCallback(async () => {
    if (enabledRef.current) await run(true)
  }, [run])
  const retry = useCallback(() => run(false), [run])

  /** Change what is on screen right now (a dragged post, a post the server just returned). An answer already on its way was asked before the change, so it is dropped. */
  const patch = useCallback((update: (data: T) => T) => {
    sequence.current += 1
    setState((current) => (current.data ? { ...current, data: update(current.data), loading: false, refreshing: false } : current))
  }, [])

  return { ...state, reload, retry, patch }
}

// ── the accounts and who is looking ───────────────────────────────────────────

export function useSocialAccounts(context: LaravelContext) {
  const ready = isLaravelContextReady(context)
  const mounted = useMounted()
  const request = useRefreshingRequest<SocialBootstrap>({
    key: 'accounts', enabled: ready, refreshMs: 5 * MINUTE, failure: 'Unable to load Social Media Publishing.',
    load: async () => toBootstrap(await socialService.accounts(context)),
  })
  // The session is only known in the browser: the server render and the first client paint must not claim it is missing.
  return { ...request, sessionMissing: mounted && !ready }
}

// ── the agent ─────────────────────────────────────────────────────────────────

/**
 * Whether the agent is switched on for this organisation, and what it offers (products, picture sources, whether a video can be made). Asked once the workspace has opened, then
 * again every ten minutes and when the person comes back to the tab. An answer that never came (the server is old, the agent is off, the network failed) is the same as "off": the
 * workspace is then exactly the one it always was, so `on` is true only when the server said so.
 */
export function useAgentOptions(context: LaravelContext, enabled: boolean) {
  const ready = isLaravelContextReady(context)
  const request = useRefreshingRequest<AgentOptions>({
    key: 'agent-options', enabled: ready && enabled, refreshMs: 10 * MINUTE, failure: 'Unable to load the agent.',
    load: async () => (await socialAgentService.options(context)).data,
  })
  return { ...request, options: request.data, on: request.data?.enabled === true }
}

// ── the calendar ──────────────────────────────────────────────────────────────

const NO_ITEMS: SocialCalendarItem[] = []

export function useSocialCalendar(context: LaravelContext, query: SocialCalendarQuery, options: { enabled: boolean; paused: boolean }) {
  const ready = isLaravelContextReady(context)
  const request = useRefreshingRequest<SocialCalendarResponse['data']>({
    key: `calendar|${queryKey(query)}`, enabled: ready && options.enabled, paused: options.paused, refreshMs: MINUTE, failure: 'Unable to load the calendar.',
    load: async () => (await socialService.calendar(context, query)).data,
  })
  const { patch } = request
  /** Put one post back, or change it, in what is on screen. */
  const replaceItem = useCallback((id: number, next: SocialCalendarItem) => patch((data) => ({ ...data, items: data.items.map((item) => (item.id === id ? next : item)) })), [patch])
  return {
    ...request,
    items: request.data?.items ?? NO_ITEMS,
    unplannedCount: request.data?.unplanned_count ?? 0,
    truncated: request.data?.truncated ?? false,
    hasLoaded: request.data !== null,
    replaceItem,
  }
}

// ── the posts list ────────────────────────────────────────────────────────────

export function useSocialPosts(context: LaravelContext, query: SocialPostQuery, enabled: boolean) {
  const ready = isLaravelContextReady(context)
  const request = useRefreshingRequest<SocialPostsResponse['data']>({
    key: `posts|${queryKey(query)}`, enabled: ready && enabled, refreshMs: MINUTE, failure: 'Unable to load the posts.',
    load: async () => (await socialService.posts(context, query)).data,
  })
  const data = request.data
  return {
    ...request,
    posts: data?.items ?? [],
    total: data?.total ?? 0,
    page: data?.page ?? 1,
    lastPage: data?.last_page ?? 1,
    counts: data?.counts ?? null,
    hasLoaded: data !== null,
  }
}

// ── posts that have no date yet ───────────────────────────────────────────────

const WITHOUT_A_DATE: SocialStatus[] = ['draft', 'pending_approval', 'approved']

/** The posts the tray lists: drafts, waiting and approved posts that nobody gave a date. The posts list cannot filter by "no date", so each status is read and the dated ones are dropped here. */
export function useUnscheduledPosts(context: LaravelContext, scope: Pick<SocialPostQuery, 'platforms' | 'connectorIds'>, enabled: boolean) {
  const ready = isLaravelContextReady(context)
  const request = useRefreshingRequest<SocialPost[]>({
    key: `unscheduled|${queryKey(scope)}`, enabled: ready && enabled, refreshMs: MINUTE, failure: 'Unable to load the posts without a date.',
    load: async () => {
      const answers = await Promise.all(WITHOUT_A_DATE.map((status) => socialService.posts(context, { ...scope, status, perPage: 100, sort: 'newest' })))
      return answers.flatMap((answer) => answer.data.items).filter((post) => !post.planned_for && !post.scheduled_for).sort((a, b) => b.id - a.id)
    },
  })
  return { ...request, posts: request.data ?? [], hasLoaded: request.data !== null }
}
