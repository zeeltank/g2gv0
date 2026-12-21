'use client'

import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'

import { PlatformApiError, describePlatformError } from '@/lib/platform/client'

export interface Loaded<T> {
  /** What the last good read of THIS key returned. Kept while a newer read is on its way, so a refresh does not blank the screen. */
  data: T | null
  /** A sentence for a person, or null. A refresh that fails keeps `data` and sets this. */
  error: string | null
  /** No answer yet for this key (the first read, or the key just changed). */
  loading: boolean
  /** The server answered 403: reading again cannot change that, so no Retry is drawn for it. */
  denied: boolean
  /** The server answered 404: for a journey, the person has no step in it (the server never says 403, so existence is not revealed). */
  missing: boolean
  reload: () => void
}

interface State<T> {
  key: string
  group: string
  data: T | null
  error: string | null
  denied: boolean
  missing: boolean
  settled: boolean
}

/**
 * One read, with loading and error states.
 *
 * - `key` names what is read (a journey, a page of people). When it changes, nothing read under the old key is shown under the new one: the screen goes back to loading, so one
 *   journey's steps are never drawn under another journey's name.
 * - `group` is the part of the key that decides what may stay on screen while the next read is out. It defaults to the whole key. A list that pages passes the module as its
 *   group, so turning a page keeps the rows (and the buttons the person is using) until the next page lands, while changing the module clears them.
 * - `refresh` is a number the screen bumps to read the SAME thing again (window focus, after a manual action). The old answer stays on screen until the new one lands, which is
 *   what lets the progress sentence change in place instead of flashing a skeleton.
 * - The loader is held in a ref and is not a dependency, so an inline arrow does not start a read on every render.
 * - Nothing here is optimistic: `data` is only ever what the server last said.
 */
export function useLoaded<T>(load: () => Promise<T>, failure: string, key: string, refresh = 0, group = key): Loaded<T> {
  const [state, setState] = useState<State<T>>({ key, group, data: null, error: null, denied: false, missing: false, settled: false })
  const [retry, bumpRetry] = useReducer((n: number) => n + 1, 0)
  const loader = useRef(load)

  useEffect(() => {
    loader.current = load
  })

  useEffect(() => {
    let cancelled = false

    loader.current()
      .then((data) => {
        if (!cancelled) setState({ key, group, data, error: null, denied: false, missing: false, settled: true })
      })
      .catch((cause: unknown) => {
        if (cancelled) return
        const status = cause instanceof PlatformApiError ? cause.status : 0
        setState((previous) => ({
          key,
          group,
          data: previous.group === group ? previous.data : null,
          error: describePlatformError(cause, failure),
          denied: status === 403,
          missing: status === 404,
          settled: true,
        }))
      })

    return () => {
      cancelled = true
    }
  }, [key, group, refresh, retry, failure])

  const own = state.key === key
  const sameGroup = state.group === group
  const reload = useCallback(() => bumpRetry(), [])

  return {
    data: sameGroup ? state.data : null,
    error: own ? state.error : null,
    loading: !own || !state.settled,
    denied: own && state.denied,
    missing: own && state.missing,
    reload,
  }
}

/**
 * Reads the screen again when the person comes back to this window or tab, so returning from the real screen a step opened shows the step flip without a reload.
 * At most once a second, so a focus that arrives together with a tab switch does not read twice.
 */
export function useRefetchOnFocus(refetch: () => void): void {
  const latest = useRef(refetch)
  const last = useRef(0)

  useEffect(() => {
    latest.current = refetch
  })

  useEffect(() => {
    const again = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      const now = Date.now()
      if (now - last.current < 1000) return
      last.current = now
      latest.current()
    }

    window.addEventListener('focus', again)
    document.addEventListener('visibilitychange', again)

    return () => {
      window.removeEventListener('focus', again)
      document.removeEventListener('visibilitychange', again)
    }
  }, [])
}

/** The journey the central page has open, kept in the address (`?journey=hrms`) so a link opens the same journey and Back works. Other parts of the address are kept. */
export function useJourneyParam(): readonly [string | null, (module: string) => void] {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const value = searchParams?.get('journey') ?? null

  const set = useCallback((module: string) => {
    const next = new URLSearchParams(searchParams?.toString() ?? '')
    next.set('journey', module)
    router.replace(`${pathname}?${next.toString()}`, { scroll: false })
  }, [searchParams, router, pathname])

  return [value, set] as const
}

/** A counter the screen bumps to ask every read on the page to run again. */
export function useRefresh(): readonly [number, () => void] {
  const [stamp, setStamp] = useState(0)
  const bump = useCallback(() => setStamp((n) => n + 1), [])

  return [stamp, bump] as const
}
